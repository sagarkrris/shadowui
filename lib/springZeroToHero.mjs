import { SPRING_START_MODULES } from './springZeroToHeroStart.mjs';
import { SPRING_ADVANCED_MODULES } from './springZeroToHeroAdvanced.mjs';
import { SPRING_ORDERS_START_EXAMPLES } from './springOrdersStartExamples.mjs';
import { SPRING_ORDERS_ADVANCED_EXAMPLES } from './springOrdersAdvancedExamples.mjs';

export const SPRING_PATH = '/learn/spring';
export const SPRING_PATH_TITLE = 'Spring Framework and Spring Boot Zero to Hero';
export const SPRING_CAPSTONE = SPRING_PATH + '/capstone';
export const SPRING_PROJECT_DOWNLOAD = '/spring-orders-lab.zip';

const framework = 'https://docs.spring.io/spring-framework/reference/7.0';
const boot = 'https://docs.spring.io/spring-boot/4.0/';
const workedExamples = {
  ...SPRING_ORDERS_START_EXAMPLES,
  ...SPRING_ORDERS_ADVANCED_EXAMPLES,
  'schema-and-jdbc': `Start with the five NOTEBOOK units seeded in schema.sql and send an authenticated order for three. OrderService calls reserve before it creates the order record. JdbcTemplate passes the quantity and SKU as separate values. When the database reports that one row changed, the service generates an order ID and timestamp, and OrderStore inserts the receipt. A read after the transaction should find two notebooks and one matching order.

If the shop tries to insert a receipt for an unknown SKU, the foreign key rejects the write. A quantity of zero violates the order table’s check constraint even if an alternate writer skips the HTTP path. Do not infer that an SQL error is a successful customer response. Read the committed inventory and order rows separately to check whether the failed write left either table changed.`,
  'jpa-versus-jdbc': `Say the Pune shop has twenty receipts to show with order ID, quantity, and UTC timestamp. A direct JDBC select can return just those columns. For a proposed Spring Data JPA version, define a projection, which is a view of selected fields, and choose a stable order such as timestamp plus order ID so rows with identical times still have a consistent place in the page.

If a different screen shows each order’s line items, loading the orders and then lazily fetching each collection can turn one query into twenty-one. That is the N+1 pattern. Measure statements in the Hibernate lesson, then compare a plan that pages the orders and loads their lines in a bounded second query. The JDBC stock update in this Orders API remains the authority when orders compete.`,
  'schema-rollout': `Suppose a second packing counter opens in Pimpri. Version one has no packing_location column. First apply a versioned change that adds it as nullable, and make version two display “location unavailable” for older rows. During the overlap, an old instance can still insert an order and a new instance can still read it. Collect schema and application version information in your deployment evidence.

Once the old writers are gone, backfill records where the packing location is known. Run a check for missing values, inspect how the backfill affects locks, and rehearse rolling back the app before tightening the constraint. If you cannot determine the location for old orders, keep an explicit unknown state in the business contract. Inventing values would corrupt reporting.`,
  'jar-and-container': `Build the download with Maven, then run the resulting JAR with the lab password in its environment. In a second terminal check /actuator/health, obtain a CSRF token with the matching session, and submit an order of three notebooks. A clean start reports UP, and the first authorized order receives 201. Repeating it in that process gets 409 because two units remain.

Stop the local JAR before launching the Docker image. The same JAR listens on the container interface, with port 8080 mapped only to host loopback. Since the H2 data belongs to the Java process, expect five units after a new container launch. This use of a container exercises delivery and configuration; a shared environment would give the service a persistent database.`,
  'observability-and-rollout': `Start a clean process with the default configuration and place two requests for three notebooks. Observe 201 followed by the expected 409, and confirm the health endpoint can still report UP. Record that 409 as a business outcome. It should be counted separately from a database timeout or a 5xx response because stock contention can be normal at the Pune shop.

Now start a candidate with an order limit of zero. The process should reject the configuration before serving traffic. Capture the specific setting in the startup log and compare it with the last working value. In a rollout, hold traffic on the previous version while you correct or roll back the configuration. Verify health and a valid order before treating the process as recovered.`,
  'final-interview': `Start from the two PENCIL units seeded by the lab. The rollback fixture temporarily prevents the application from inserting a PENCIL order. It then calls the managed service and checks state after the call throws. With the service transaction applied, the reservation rolls back, two units remain, and no PENCIL order is stored.

In a disposable copy, remove the transaction annotation from the service and run only that fixture. Predict that the insert still fails and the earlier reserve statement has already committed, so the stock assertion now disagrees. Restore the annotation, rerun, and explain the change. For the interview follow-up, name the separate case where a transaction commits and the client loses only its response.`,
};

const persistence = {
  id: 'persistence',
  title: 'Persist orders and inventory',
  checkpoint: 'Follow the stock change into the database and explain what the schema protects.',
  lessons: [
    {
      id: 'schema-and-jdbc', title: 'Read the schema and write with JDBC', level: 'Intermediate',
      scenario: 'A Pune stationery shop starts the day with five NOTEBOOK units and two PENCIL units. Each order needs a unique ID, a known item, a positive quantity, and a timestamp.',
      mechanism: 'A schema defines tables and their constraints. The inventory row is identified by its SKU, a code representing a product. The orders table refers to that SKU with a foreign key. Spring’s JdbcTemplate runs SQL and binds values to placeholders. In this project, schema.sql initializes each fresh in-memory H2 database.',
      steps: ['OrderService builds the order', 'OrderStore passes SQL and values to JdbcTemplate', 'H2 checks constraints and records the row'],
      lab: {
        command: 'mvn -Dtest=OrdersApplicationTest test',
        expected: 'The successful HTTP request creates one order. The rollback test verifies the stock and order count after a forced failure.',
        exercise: 'Open schema.sql and OrderStore.java. Match each insert placeholder to its field. Trace which constraint rejects a negative quantity if application validation is bypassed.',
      },
      question: 'Why use both application validation and database constraints?',
      answer: 'Application validation can explain a bad request to the caller. A database constraint enforces the rule for every database writer. I use both for durable invariants such as a positive quantity, and I test the resulting database state as well as the HTTP response.',
      followUp: {
        question: 'How would you prepare this schema for a shared deployment?',
        answer: 'Use versioned migrations and verify them on the target engine. For a new eventually required column, add it first, deploy code that can handle both versions, backfill existing rows, and add the constraint after verification. A fresh H2 initialization script exercises a different lifecycle.',
      },
      source: { label: 'Spring JDBC reference', href: framework + '/data-access/jdbc/core.html' },
    },
    {
      id: 'jpa-versus-jdbc', title: 'Choose JDBC or Spring Data JPA', level: 'Intermediate',
      scenario: 'The shop wants an order history screen. It needs a page of recent orders, and the owner wants to avoid a separate query for every order shown.',
      mechanism: 'JPA maps Java objects to rows and tracks changes to managed entities in a persistence context. Spring Data JPA adds a repository abstraction over JPA. JDBC gives the team direct control of SQL and update counts. The Orders API uses JDBC for its conditional stock update. The JPA comparison in this lesson is a design exercise.',
      steps: ['Request an order-history page', 'Choose a bounded select or a JPA projection', 'Inspect the result and the SQL query count'],
      lab: {
        command: 'mvn -Dtest=OrdersApplicationTest test',
        expected: 'The reference JDBC wiring and state assertions pass. The Orders lab has no JPA dependency.',
        exercise: 'Find the exact update that reports whether stock was reserved. Sketch a separate read-only order-history projection with only ID, quantity and timestamp. Explain how you would measure query count for 20 orders.',
      },
      question: 'When would you choose JDBC over JPA for this service?',
      answer: 'I’d use JDBC for a small, deliberate SQL write where the affected row count determines the API result. I’d consider JPA when I need to work with related entities and their lifecycle, and inspect its SQL for reads that need predictable cost. Both can participate in a Spring transaction.',
      followUp: {
        question: 'Would you make every relationship eager to fix N+1 queries?',
        answer: 'I’d choose the fetch plan for the specific read. An eager mapping can load data that other screens do not use. For order history, a projection may be enough. If I need paged orders with collections, I would test paging the order IDs first and then fetching the related data while preserving page order.',
      },
      source: { label: 'Spring Data JPA reference', href: 'https://docs.spring.io/spring-data/jpa/reference/index.html' },
      related: { label: 'Run the Hibernate fetching and pagination lessons', href: '/learn/hibernate#fetching' },
    },
    {
      id: 'schema-rollout', title: 'Plan a database migration while orders keep coming', level: 'Advanced',
      scenario: 'The Pune shop opens a second packing counter. New orders will record their packing location. Existing orders still need to load while both application versions serve traffic.',
      mechanism: 'A migration is a versioned change to the database schema or data. Add a nullable column first, deploy code that can read old rows and populate new ones, then retire old writers. Backfill old rows only when their location can be established. Add a required constraint after validating the invariant. The H2 fixture initializes a new database, so the rollout is a design exercise.',
      steps: ['Add the optional location column', 'Deploy compatible code and retire older writers', 'Backfill, validate and then enforce the rule'],
      lab: {
        command: 'mvn -Dtest=OrdersApplicationTest test',
        expected: 'The reference tests start from schema.sql and prove the existing order contract. They do not run a schema migration.',
        exercise: 'Mark which version can write each row shape. Plan tests for a fresh database, an upgrade with existing rows, both app versions writing during the overlap, and a failed or restarted backfill.',
      },
      question: 'How would you add a required column to a busy orders table?',
      answer: 'I’d add the column in a form the old code can still write, roll out compatible readers and writers, and backfill in batches. Then I’d verify that all remaining writers populate the column and that no missing values remain before enforcing the constraint. I’d test the migration on a copy with realistic rows and check how long it holds locks.',
      followUp: {
        question: 'What does a rollback to the old app version require once the column is mandatory?',
        answer: 'The old app cannot write a mandatory value it does not know. Keep the constraint change outside the rollback window, or provide a valid compatible database default if the domain has one. Rehearse application rollback with the schema you will actually have.',
      },
      source: { label: 'PostgreSQL ALTER TABLE', href: 'https://www.postgresql.org/docs/current/sql-altertable.html' },
    },
  ],
};

const delivery = {
  id: 'delivery',
  title: 'Package, diagnose and complete the project',
  checkpoint: 'Run the packaged API, prove its failure behavior, and defend the design in a mock interview.',
  lessons: [
    {
      id: 'jar-and-container', title: 'Run an executable JAR and package a container', level: 'Intermediate',
      scenario: 'A teammate in Bengaluru checks out the same project and needs to run the same build your Pune team tested.',
      mechanism: 'The Maven build creates an executable JAR with the application and dependencies. The Dockerfile copies that artifact into a Java 21 runtime image. The app listens on the container network in this exercise, while the host port is published only on localhost. Supply the throwaway lab password as a runtime setting.',
      steps: ['Package the project and run its tests', 'Run the same artifact with a Java 21 runtime', 'Probe health and send one verified order'],
      lab: {
        command: 'mvn clean package\nLAB_PASSWORD=local-training-only java -jar target/spring-orders-1.0.0.jar',
        expected: 'From a second terminal, curl -fsS http://127.0.0.1:8080/actuator/health reports UP. See the capstone for the Docker build and the order request.',
        exercise: 'Stop the JAR before running the container version. Compare the response to the same health probe and secured order request. Use fresh inventory for each run.',
      },
      question: 'Why package the same artifact you tested?',
      answer: 'A reproducible artifact lets me link a deployed process to the exact build that passed tests. I keep environment configuration outside the artifact and smoke-test a real request after startup. This lab uses a local in-memory database that resets on restart, so it proves packaging and HTTP behavior.',
      followUp: {
        question: 'What changes before a shared or public deployment?',
        answer: 'Use an externally managed database and migrations, set up TLS and real identity, and supply secrets through the deployment platform. Rehearse a rollout and rollback with the same artifact in a controlled environment and verify business outcomes alongside health.',
      },
      source: { label: 'Spring Boot packaging with Maven', href: boot + 'maven-plugin/packaging.html' },
      related: { label: 'Run the capstone packaging checkpoint', href: SPRING_CAPSTONE + '#package' },
    },
    {
      id: 'observability-and-rollout', title: 'Diagnose startup and traffic separately', level: 'Advanced',
      scenario: 'During the back-to-school sale, the shop’s health endpoint reports UP, yet a customer sees a 409. Ten minutes later, a new process fails at startup after a configuration change.',
      mechanism: 'The two signals describe different boundaries. Use startup logs and validation errors to diagnose whether a process can start. Use HTTP status, latency, and stored state to diagnose traffic. Readiness determines whether to route traffic to the instance. Liveness helps the platform decide whether to restart it.',
      steps: ['Check the process and effective configuration', 'Compare health with the API outcome', 'Verify the write and decide whether to roll back'],
      lab: {
        command: 'LAB_PASSWORD=local-training-only java -jar target/spring-orders-1.0.0.jar --orders.max-quantity=0',
        expected: 'After packaging, the process fails configuration validation. Starting with the normal configuration restores startup. A valid stock conflict is still possible while health is UP.',
        exercise: 'Write a rollout plan for a lower maximum quantity. Name a signal for startup failure and a business traffic signal, then state the rollback artifact and configuration.',
      },
      question: 'How do you decide whether a healthy service is behaving correctly?',
      answer: 'I check the user operation alongside health. I compare successful orders, expected inventory conflicts, unexpected server errors, and response latency. If a request fails, I use logs and the order state to locate the boundary. Health tells me whether the configured checks passed.',
      followUp: {
        question: 'Should a shared database outage fail liveness?',
        answer: 'Generally I would keep liveness independent of a shared database. Restarting every instance can add load without restoring the database. I would decide whether readiness should withdraw traffic based on the availability policy, and verify recovery with a real order.',
      },
      source: { label: 'Spring Boot Actuator endpoints and probes', href: boot + 'reference/actuator/endpoints.html' },
    },
    {
      id: 'final-interview', title: 'Graduate with a live diagnosis and mock interview', level: 'Advanced',
      scenario: 'In a mock backend interview, the shop reports a failed HTTP request and asks whether stock was lost. Navigate from request evidence to database state, propose a fix, and demonstrate it.',
      mechanism: 'An HTTP response, an application transaction, and a persisted database state represent different boundaries. A deterministic fault demonstrates rollback. A concurrent test demonstrates whether competing requests preserve the inventory invariant. A timed-out client may still face an ambiguous result, which needs its own retry contract.',
      steps: ['Observe the response and logs', 'Read stock and orders after the request ends', 'Predict, fix, retest and explain the trade-off'],
      lab: {
        command: 'mvn clean package',
        expected: 'The project packages after passing HTTP security, validation, concurrency, rollback, and proxy tests.',
        exercise: 'Follow the capstone acceptance list. In a disposable copy, temporarily remove @Transactional from OrderService.place and run the focused rollback test. Predict which assertion will fail, restore the annotation and rerun. Then explain how you would handle an ambiguous client retry.',
      },
      question: 'How would you prove that a failed order did not lose stock?',
      answer: 'I’d start with a known stock count, force the database insert to fail after the reservation, and let the request finish. I’d read stock and orders independently, compare them with the starting state, and make that check a regression test. I’d also test two competing requests, since rollback and concurrency are separate failure cases.',
      followUp: {
        question: 'What evidence would distinguish a lost response from a rolled-back order?',
        answer: 'Look up the outcome associated with the same caller and operation key after the server finishes. A committed outcome can be returned on retry. With no key, a timeout gives no reliable answer and retrying can create another order. The reference lab leaves the operation key as a design extension.',
      },
      source: { label: 'Spring transaction boundaries', href: framework + '/data-access/transaction/declarative/annotations.html' },
      related: { label: 'Complete the Orders API capstone', href: SPRING_CAPSTONE + '#acceptance' },
    },
  ],
};

export const SPRING_ZERO_TO_HERO_MODULES = [
  ...SPRING_START_MODULES,
  persistence,
  ...SPRING_ADVANCED_MODULES,
  delivery,
].map(courseModule => ({
  ...courseModule,
  lessons: courseModule.lessons.map(lesson => ({ ...lesson, workedExample: workedExamples[lesson.id] })),
}));

export const SPRING_PATH_LESSONS = SPRING_ZERO_TO_HERO_MODULES.flatMap(module => module.lessons);

export function springPathLessonHref(id) {
  return `${SPRING_PATH}/lessons/${id}`;
}

export function springPathProgressId(id) {
  return `spring-zero-to-hero-${id}`;
}
