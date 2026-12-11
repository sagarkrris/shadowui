import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;

final class RagIndexerChecks {
    public static void main(String[] args) throws IOException, InterruptedException {
        Path tempCorpus = Path.of(args[0]);
        Path original = Path.of(args[1]);
        for (String name : List.of("collections.txt", "runtime.txt")) {
            Files.copy(original.resolve(name), tempCorpus.resolve(name));
        }
        Files.writeString(tempCorpus.resolve("unapproved.txt"), "java maps secret forbidden");
        var buffer = new ByteArrayOutputStream();
        try (var out = new PrintStream(buffer, true, StandardCharsets.UTF_8)) {
            IndexerRag.run(tempCorpus, "java maps", (question, evidence) -> {
                check(evidence.getFirst().id().equals("collections.txt"), "Rank collection evidence first");
                check(evidence.stream().noneMatch(passage -> passage.text().contains("secret")), "Exclude unapproved text");
                return Optional.of("Fixture answer");
            }, out);
            check(buffer.toString(StandardCharsets.UTF_8).startsWith("Fixture answer"), "Print the generator result");

            buffer.reset();
            IndexerRag.run(tempCorpus, "secret", (question, evidence) -> {
                throw new AssertionError("A no-match request must skip generation");
            }, out);
            check(buffer.toString(StandardCharsets.UTF_8).contains("No answer"), "Print an explicit abstention");

            Files.writeString(tempCorpus.resolve("collections.txt"), "java maps " + "padding ".repeat(550));
            try {
                IndexerRag.run(tempCorpus, "java maps", RagAnswers::extractive, out);
                throw new AssertionError("Oversized passages must be rejected");
            } catch (IOException expected) {
                check(expected.getMessage().contains("4 KiB"), "Reject the oversized sample before generation");
            }
        }
        System.out.println("File Indexer RAG integration checks passed");
    }

    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
