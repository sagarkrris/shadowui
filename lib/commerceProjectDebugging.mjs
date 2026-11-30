export const COMMERCE_TROUBLESHOOTING_PATH = '/learn/commerce-platform/troubleshooting';

export const COMMERCE_DEBUGGING_MODULE = {
  id: 'debug-implementation',
  title: 'Diagnose implementation errors without guessing',
  lesson: 'A visible error often appears at a different boundary from its cause. A 503 may begin in a dependency call, while a duplicate message may come from a successful write followed by an acknowledgement failure. Start with the earliest inconsistent fact. Capture one order ID, its request and response, the first causal exception in the relevant service, and the state owned by that service.',
  nfr: 'A deployment has to be diagnosable. The proposed acceptance rule is that the duty engineer can correlate acceptance, reservation, payment, publication, and packing for a selected synthetic order. Collect IDs and state changes. Keep credentials, tokens, and personal order contents out of shared evidence.',
  decisions: [
    'Start by classifying the failing boundary. Compilation, application startup, request handling, a database commit, and message acknowledgement require different evidence.',
    'Reproduce the smallest failure with one order ID and a deadline. Use a new ID for a new checkout, and keep the same ID when checking an ambiguous result.',
    'Fix the condition that violated the contract. Preserve the exception cause, then prove the corrected behavior and one neighboring failure before restarting or replaying more work.',
  ],
  deliverable: 'Write an incident record with the observed symptom, impact, first causal evidence, one rejected hypothesis, the chosen fix, and a regression check. Attach the sanitized response or database result that proves the outcome.',
  verification: 'Choose one repeatable fault from the troubleshooting guide. Record what the caller sees before the fix and compare the affected state after recovery. Verify at least one invalid or duplicate request after the fix so a permissive workaround cannot pass.',
  example: `A school in Nashik retries an approved checkout after a timeout. The support dashboard shows PAYING and the payment service has a CAPTURED row. A novice might place a second order to see whether it works. Instead, capture the original ID and read the payment record, the outgoing reply, and the current Orders status. In the post-commit acknowledgement exercise, the durable payment already exists, so replay must not create a second charge.

Read the broker and service evidence after recovery. If the payment reply was pending, let the relay resend it with the original message ID. If Orders already reports CONFIRMED, move on to check whether fulfillment was handed off. The regression is one payment record, an appropriate terminal checkout state, and a stable packing timestamp when the fulfillment request is repeated.`,
  question: 'When a distributed checkout fails, how do you decide where to investigate first?',
  answer: 'I start with what the caller observed and the original order ID. Then I look at what each service committed in order. That tells me whether the problem is acceptance, a stored effect, or delivery of the next step. I reproduce one case, fix that boundary, and verify both the HTTP response and the data before I replay anything.',
  followUp: {
    question: 'Why is restarting every container a poor first step for an intermittent failure?',
    answer: 'A restart can clear transient symptoms or change who owns unfinished work, but it cannot establish which effects were already committed. I capture evidence first, then restart only when it addresses a diagnosed dependency or is part of a controlled reproduction. I compare durable state before and after recovery and keep the original identifiers during replay.',
  },
  related: [{ label: 'Open the implementation troubleshooting guide', href: COMMERCE_TROUBLESHOOTING_PATH }],
};
