import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class OpenAiRagGeneratorTest {
    private static final String API_KEY = "sample-credential";
    private static final String QUESTION = "Where are \"maps\"?\nCheck the index.";
    private static final List<RagRetrieval.Passage> EVIDENCE = List.of(
            new RagRetrieval.Passage("collections.txt", "A map associates keys with values."));

    private final AtomicInteger calls = new AtomicInteger();
    private final AtomicReference<String> method = new AtomicReference<>();
    private final AtomicReference<String> auth = new AtomicReference<>();
    private final AtomicReference<String> contentType = new AtomicReference<>();
    private final AtomicReference<byte[]> request = new AtomicReference<>();
    private volatile int status = 200;
    private volatile String response = "";
    private final CountDownLatch releaseResponse = new CountDownLatch(1);
    private volatile boolean delayResponse;
    private HttpServer server;
    private URI endpoint;

    @BeforeEach
    void startStub() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/responses", exchange -> {
            try (exchange) {
                calls.incrementAndGet();
                method.set(exchange.getRequestMethod());
                auth.set(exchange.getRequestHeaders().getFirst("Authorization"));
                contentType.set(exchange.getRequestHeaders().getFirst("Content-Type"));
                request.set(exchange.getRequestBody().readAllBytes());
                byte[] body = response.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(status, body.length);
                if (delayResponse) {
                    try {
                        releaseResponse.await();
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        return;
                    }
                }
                exchange.getResponseBody().write(body);
            }
        });
        server.start();
        endpoint = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/v1/responses");
    }

    @AfterEach
    void stopStub() {
        releaseResponse.countDown();
        server.stop(0);
    }

    @Test
    void sendsOnlyTheSelectedEvidenceAndFindsTextAfterReasoningItems() throws Exception {
        response = """
                {"status":"completed","output":[
                  {"type":"reasoning","summary":[]},
                  {"type":"message","role":"assistant","status":"completed","content":[
                    {"type":"output_text","text":"Consult the collections guide."},
                    {"type":"output_text","text":" It describes maps."}]}
                ]}
                """;
        try (var client = HttpClient.newHttpClient()) {
            assertEquals("Consult the collections guide. It describes maps.",
                    generator(client).generate(QUESTION, EVIDENCE).orElseThrow());
        }
        assertEquals(1, calls.get());
        assertEquals("POST", method.get());
        assertEquals("Bearer " + API_KEY, auth.get());
        assertEquals("application/json", contentType.get());
        var mapper = new ObjectMapper();
        var payload = mapper.readTree(request.get());
        assertEquals("sample-model", payload.get("model").textValue());
        assertTrue(payload.get("store").isBoolean());
        assertFalse(payload.get("store").booleanValue());
        assertTrue(payload.get("max_output_tokens").intValue() > 0);
        assertFalse(payload.has("tools"));
        assertFalse(payload.has("previous_response_id"));
        assertTrue(payload.get("instructions").textValue().contains("NO_ANSWER"));
        var input = mapper.readTree(payload.get("input").textValue());
        assertEquals(QUESTION, input.get("question").textValue());
        assertEquals(1, input.get("evidence").size());
        assertEquals("collections.txt", input.at("/evidence/0/id").textValue());
        assertEquals(EVIDENCE.getFirst().text(), input.at("/evidence/0/text").textValue());
    }

    @Test
    void abstainsOnIncompleteRefusedOrEvidenceUnsupportedOutput() throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            var generator = generator(client);
            response = """
                    {"status":"incomplete","output":[{"type":"message","role":"assistant","content":[
                      {"type":"output_text","text":"An incomplete answer"}]}]}
                    """;
            assertTrue(generator.generate(QUESTION, EVIDENCE).isEmpty());
            response = """
                    {"status":"completed","output":[{"type":"message","role":"assistant","content":[
                      {"type":"output_text","text":"Discard this output"},
                      {"type":"refusal","refusal":"Declined"}]}]}
                    """;
            assertTrue(generator.generate(QUESTION, EVIDENCE).isEmpty());
            response = """
                    {"status":"completed","output":[{"type":"message","role":"assistant","content":[
                      {"type":"output_text","text":" NO_ANSWER "}]}]}
                    """;
            assertTrue(generator.generate(QUESTION, EVIDENCE).isEmpty());
        }
    }

    @Test
    void noEvidenceDoesNotCallTheProvider() throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            assertTrue(generator(client).generate(QUESTION, List.of()).isEmpty());
        }
        assertEquals(0, calls.get());
    }

    @Test
    void reportsHttpAndMalformedJsonWithoutEchoingResponse() throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            var generator = generator(client);
            status = 429;
            response = "an upstream diagnostic with sensitive material";
            assertEquals("OpenAI returned HTTP 429",
                    assertThrows(IOException.class, () -> generator.generate(QUESTION, EVIDENCE)).getMessage());
            status = 200;
            response = "{an upstream diagnostic with sensitive material";
            var malformed = assertThrows(IOException.class, () -> generator.generate(QUESTION, EVIDENCE));
            assertEquals("OpenAI returned invalid JSON", malformed.getMessage());
            assertNull(malformed.getCause());
        }
    }

    @Test
    void rejectsAnOversizedProviderResponse() throws Exception {
        response = """
                {"status":"completed","output":[{"type":"message","role":"assistant","content":[
                  {"type":"output_text","text":"%s"}]}]}
                """.formatted("A".repeat(140_000));
        try (var client = HttpClient.newHttpClient()) {
            assertEquals("OpenAI response could not be read",
                    assertThrows(IOException.class, () -> generator(client).generate(QUESTION, EVIDENCE)).getMessage());
        }
    }

    @Test
    void limitsTheTimeSpentWaitingForTheResponseBody() throws Exception {
        delayResponse = true;
        response = "{\"status\":\"completed\",\"output\":[]}";
        try (var client = HttpClient.newHttpClient()) {
            var generator = new OpenAiRagGenerator(client, endpoint, API_KEY, "sample-model", Duration.ofMillis(500));
            assertThrows(HttpTimeoutException.class, () -> generator.generate(QUESTION, EVIDENCE));
        }
    }

    private OpenAiRagGenerator generator(HttpClient client) {
        return new OpenAiRagGenerator(client, endpoint, API_KEY, "sample-model", Duration.ofSeconds(5));
    }
}
