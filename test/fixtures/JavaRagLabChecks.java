import java.io.IOException;
import java.util.List;
import java.util.Optional;

final class JavaRagLabChecks {
  private static final List<RagRetrieval.Passage> RUNBOOKS = List.of(
      new RagRetrieval.Passage("z-one", "Maps maps maps use keys."),
      new RagRetrieval.Passage("a-one", "Maps hold entries."),
      new RagRetrieval.Passage("b-two", "Java maps associate keys with values."),
      new RagRetrieval.Passage("zz-fourth", "Maps also form indexes."),
      new RagRetrieval.Passage("staff-only", "Reset Java maps through the restricted settings."),
      new RagRetrieval.Passage("unrelated", "Records carry components."));

  public static void main(String[] args) throws Exception {
    checkRetrieval();
    checkAnswerBoundary();
    checkAbstentionAndFailure();
    System.out.println("Java RAG ranking, evidence boundary and abstention checks passed");
  }

  private static void checkRetrieval() throws Exception {
    var matches = RagRetrieval.topMatches(
        RUNBOOKS, "JAVA maps maps", passage -> !passage.id().equals("staff-only"), 2);
    expect(matches.stream().map(RagRetrieval.Passage::id).toList()
        .equals(List.of("b-two", "a-one")), "Rank distinct overlaps and break ties by ID");
    expect(RagRetrieval.topMatches(RUNBOOKS, "reset", passage -> false, 1).isEmpty(),
        "Denied passages never enter the top results");
    expect(RagRetrieval.topMatches(RUNBOOKS, "entries", passage -> true, 10).size() == 1,
        "A large limit does not fill the result with zero-score passages");
    expect(RagRetrieval.topMatches(List.of(), "java", passage -> true, 1).isEmpty(),
        "An empty corpus is valid");
    expect(RagRetrieval.topMatches(List.of(new RagRetrieval.Passage("cafe", "Café")),
        "CAFE\u0301", passage -> true, 1).size() == 1, "Match normalized Unicode tokens");
    reject(IllegalArgumentException.class,
        () -> RagRetrieval.topMatches(RUNBOOKS, "maps", passage -> true, 0));
    reject(IllegalArgumentException.class,
        () -> RagRetrieval.topMatches(RUNBOOKS, "maps", passage -> true, 11));
    reject(IllegalArgumentException.class, () -> RagRetrieval.topMatches(List.of(
        new RagRetrieval.Passage("same", "Java"), new RagRetrieval.Passage("same", "maps")),
        "maps", passage -> true, 1));
    reject(IllegalArgumentException.class, () -> new RagRetrieval.Passage(" ", "maps"));
  }

  private static void checkAnswerBoundary() throws Exception {
    var answer = RagAnswers.ask(RUNBOOKS, "java maps", passage -> !passage.id().equals("staff-only"),
        (question, evidence) -> {
          expect(question.equals("java maps"), "The original question reaches the generator");
          expect(evidence.stream().map(RagRetrieval.Passage::id).toList()
              .equals(List.of("b-two", "a-one", "z-one")),
              "The generator receives only ranked, authorized passages");
          reject(UnsupportedOperationException.class, () -> evidence.removeFirst());
          return Optional.of(" " + evidence.getFirst().text() + " ");
        }).orElseThrow();
    expect(answer.text().equals("Java maps associate keys with values."), "Return valid generator text");
    expect(answer.sourceIds().equals(List.of("b-two", "a-one", "z-one")),
        "Attach IDs from the evidence supplied");
    reject(UnsupportedOperationException.class, () -> answer.sourceIds().clear());
    var extracted = RagAnswers.ask(RUNBOOKS, "maps", passage -> !passage.id().equals("staff-only"),
        RagAnswers::extractive).orElseThrow();
    expect(extracted.text().equals("Maps hold entries."), "Offline adapter copies the first ranked passage");
  }

  private static void checkAbstentionAndFailure() throws Exception {
    RagAnswers.Generator mustNotRun = (question, evidence) -> {
      throw new AssertionError("No evidence should never invoke the generator");
    };
    for (String question : List.of("", "  ", "?!", "unmatched")) {
      expect(RagAnswers.ask(RUNBOOKS, question, passage -> true, mustNotRun).isEmpty(),
          "Empty evidence yields no answer");
    }
    expect(RagAnswers.ask(RUNBOOKS, "reset", passage -> !passage.id().equals("staff-only"), mustNotRun)
        .isEmpty(), "An unauthorized match is not evidence");
    expect(RagAnswers.ask(RUNBOOKS, "maps", passage -> true, (question, evidence) -> Optional.empty())
        .isEmpty(), "A generator refusal yields no answer");
    expect(RagAnswers.ask(RUNBOOKS, "maps", passage -> true, (question, evidence) -> Optional.of("  "))
        .isEmpty(), "Whitespace is not an answer");
    reject(IOException.class, () -> RagAnswers.ask(RUNBOOKS, "maps", passage -> true,
        (question, evidence) -> { throw new IOException("model unavailable"); }));
    reject(InterruptedException.class, () -> RagAnswers.ask(RUNBOOKS, "maps", passage -> true,
        (question, evidence) -> { throw new InterruptedException("caller cancelled"); }));
  }

  private static void reject(Class<? extends Exception> type, CheckedAction action) {
    try {
      action.run();
    } catch (Exception failure) {
      if (type.isInstance(failure)) return;
      throw new AssertionError("Expected " + type.getSimpleName(), failure);
    }
    throw new AssertionError("Expected " + type.getSimpleName());
  }

  private static void expect(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }

  @FunctionalInterface
  private interface CheckedAction {
    void run() throws Exception;
  }
}
