import java.io.IOException;
import java.nio.file.Path;

public final class OpenAiIndexerRag {
    private OpenAiIndexerRag() {}

    public static void main(String[] args) throws IOException, InterruptedException {
        if (args.length != 2) {
            throw new IllegalArgumentException("Usage: OpenAiIndexerRag <sample directory> <question>");
        }
        try (var generator = OpenAiRagGenerator.fromEnvironment()) {
            IndexerRag.run(Path.of(args[0]), args[1], generator, System.out);
        }
    }
}
