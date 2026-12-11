export const RAG_RETRIEVAL_SOURCE = String.raw`import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.function.Predicate;
import java.util.regex.Pattern;

final class RagRetrieval {
  private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{N}][\\p{L}\\p{N}\\p{M}]*");

  record Passage(String id, String text) {
    Passage {
      if (id == null || id.isBlank() || text == null || text.isBlank()) {
        throw new IllegalArgumentException("Passage needs an ID and text");
      }
    }
  }

  private record ScoredPassage(Passage passage, int score) {}

  static List<Passage> topMatches(List<Passage> corpus, String question,
      Predicate<Passage> allowed, int limit) {
    Objects.requireNonNull(corpus, "Corpus is required");
    Objects.requireNonNull(question, "Question is required");
    Objects.requireNonNull(allowed, "Authorization rule is required");
    if (limit < 1 || limit > 10) {
      throw new IllegalArgumentException("Limit must be between 1 and 10");
    }

    Set<String> questionTerms = terms(question);
    if (questionTerms.isEmpty()) return List.of();

    var seenIds = new HashSet<String>();
    var matches = new ArrayList<ScoredPassage>();
    for (Passage passage : corpus) {
      if (!seenIds.add(passage.id())) {
        throw new IllegalArgumentException("Duplicate passage ID");
      }
      if (!allowed.test(passage)) continue;

      Set<String> passageTerms = terms(passage.text());
      int overlap = 0;
      for (String term : questionTerms) {
        if (passageTerms.contains(term)) overlap++;
      }
      if (overlap > 0) matches.add(new ScoredPassage(passage, overlap));
    }

    return matches.stream()
        .sorted(Comparator.comparingInt(ScoredPassage::score).reversed()
            .thenComparing(match -> match.passage().id()))
        .limit(limit)
        .map(ScoredPassage::passage)
        .toList();
  }

  private static Set<String> terms(String text) {
    String normalized = Normalizer.normalize(text.toLowerCase(Locale.ROOT), Normalizer.Form.NFC);
    var matcher = WORD.matcher(normalized);
    var terms = new HashSet<String>();
    while (matcher.find()) terms.add(matcher.group());
    return terms;
  }
}`;

export const RAG_ANSWER_SOURCE = `import java.io.IOException;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Predicate;

final class RagAnswers {
  private static final int EVIDENCE_LIMIT = 3;

  @FunctionalInterface
  interface Generator {
    Optional<String> generate(String question, List<RagRetrieval.Passage> evidence)
        throws IOException, InterruptedException;
  }

  record Answer(String text, List<String> sourceIds) {
    Answer {
      sourceIds = List.copyOf(sourceIds);
    }
  }

  static Optional<Answer> ask(List<RagRetrieval.Passage> corpus, String question,
      Predicate<RagRetrieval.Passage> allowed, Generator generator)
      throws IOException, InterruptedException {
    Objects.requireNonNull(generator, "Generator is required");
    var evidence = RagRetrieval.topMatches(corpus, question, allowed, EVIDENCE_LIMIT);
    if (evidence.isEmpty()) return Optional.empty();

    return generator.generate(question, evidence)
        .map(String::strip)
        .filter(text -> !text.isEmpty())
        .map(text -> new Answer(text, evidence.stream().map(RagRetrieval.Passage::id).toList()));
  }

  static Optional<String> extractive(String question, List<RagRetrieval.Passage> evidence) {
    return evidence.stream().findFirst().map(RagRetrieval.Passage::text);
  }

  public static void main(String[] args) throws IOException, InterruptedException {
    String question = args.length == 0 ? "java maps" : String.join(" ", args);
    var corpus = List.of(
        new RagRetrieval.Passage("collections", "Java maps associate keys with values."),
        new RagRetrieval.Passage("runtime", "Thread interruption requests cooperative cancellation."),
        new RagRetrieval.Passage("admin-only", "Reset Java maps through the restricted settings."));
    var answer = ask(corpus, question, passage -> !passage.id().equals("admin-only"),
        RagAnswers::extractive);
    if (answer.isPresent()) {
      System.out.println(answer.get().text());
      System.out.println("Evidence supplied: " + String.join(", ", answer.get().sourceIds()));
    } else {
      System.out.println("No supported answer.");
    }
  }
}`;
