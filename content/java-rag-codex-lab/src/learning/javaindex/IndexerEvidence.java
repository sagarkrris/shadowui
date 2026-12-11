package learning.javaindex;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/** Connects the existing File Indexer to the RAG lab's sample passages. */
public final class IndexerEvidence {
    private static final Set<String> APPROVED_SAMPLES = Set.of("collections.txt", "runtime.txt");
    private static final int MAX_PASSAGE_BYTES = 4_096;

    private IndexerEvidence() {}

    public static Map<String, String> find(Path sampleDirectory, String question)
            throws IOException, InterruptedException {
        var terms = SearchIndex.terms(question);
        if (terms.isEmpty()) return Map.of();

        SearchIndex index = FileIndexer.build(sampleDirectory, 1);
        var matches = new TreeSet<String>();
        // The original search is conjunctive. Union single-term hits for candidate recall.
        for (String term : terms) {
            matches.addAll(index.search(term));
        }
        matches.retainAll(APPROVED_SAMPLES);

        var passages = new LinkedHashMap<String, String>();
        for (String name : matches) {
            Path path = sampleDirectory.resolve(name);
            try (var input = Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)) {
                byte[] bytes = input.readNBytes(MAX_PASSAGE_BYTES + 1);
                if (bytes.length > MAX_PASSAGE_BYTES) {
                    throw new IOException("Sample passage exceeds 4 KiB: " + name);
                }
                String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
                if (!text.isBlank()) passages.put(name, text.strip());
            }
        }
        return Map.copyOf(passages);
    }
}
