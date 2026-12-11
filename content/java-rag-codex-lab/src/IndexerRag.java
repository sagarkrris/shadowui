import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Path;
import learning.javaindex.IndexerEvidence;

/** A companion command for the existing Java File Indexer. */
final class IndexerRag {
    private IndexerRag() {}

    public static void main(String[] args) throws IOException, InterruptedException {
        if (args.length != 2) {
            System.err.println("Usage: IndexerRag <sample-directory> <question>");
            System.exit(2);
        }
        run(Path.of(args[0]), args[1], RagAnswers::extractive, System.out);
    }

    static void run(Path sampleDirectory, String question, RagAnswers.Generator generator, PrintStream out)
            throws IOException, InterruptedException {
        var corpus = IndexerEvidence.find(sampleDirectory, question).entrySet().stream()
                .map(entry -> new RagRetrieval.Passage(entry.getKey(), entry.getValue()))
                .toList();
        var answer = RagAnswers.ask(corpus, question, passage -> true, generator);
        if (answer.isEmpty()) {
            out.println("No answer from the approved sample passages.");
            return;
        }
        out.println(answer.get().text());
        out.println("Evidence supplied: " + String.join(", ", answer.get().sourceIds()));
    }
}
