const orders = 'src/main/java/learning/orders/';
const tests = 'src/test/java/learning/orders/';

// Each example points into the same source tree that ships in the project ZIP.
export const SPRING_ORDER_EXAMPLES = {
  'java-and-objects': [orders + 'OrderService.java', '    OrderService(', '    @Transactional'],
  'maven-build': ['pom.xml', '  <dependencies>', '  <build>'],
  'constructor-injection': [tests + 'OrderServiceTest.java', '            context.registerBean(OrderStore', '            var order'],
  'bean-registration': [orders + 'OrdersApplication.java', '@SpringBootApplication'],
  'bean-scope-lifecycle': [tests + 'OrderServiceTest.java', '            var service', '            var order'],
  'boot-entry-point': [orders + 'OrdersApplication.java', '@SpringBootApplication'],
  'starter-and-conditions': ['src/main/java/learning/defaults/OrderClockAutoConfiguration.java', '@AutoConfiguration'],
  'external-configuration': [orders + 'OrderPolicy.java', '@Validated'],
  'mvc-route': [orders + 'OrderController.java', '    @PostMapping', '    @ExceptionHandler'],
  'json-request-body': [orders + 'OrderController.java', '    @PostMapping', '    @ExceptionHandler'],
  'validate-order': [orders + 'OrderController.java', '    record OrderRequest', '\n}'],
  'http-error-contract': [orders + 'OrderController.java', '    @ExceptionHandler', '    record OrderRequest'],
  'schema-and-jdbc': ['src/main/resources/schema.sql', 'create table inventory'],
  'rollback-an-order': [orders + 'OrderService.java', '    @Transactional', '    record Order'],
  'race-two-reservations': [orders + 'OrderStore.java', '    boolean reserve(', '\n}'],
  'authenticate-and-authorize': [orders + 'OrderSecurity.java', '    @Bean', '\n}'],
  'protect-a-browser-write': [orders + 'OrderController.java', '    @GetMapping("/csrf")', '    @PostMapping'],
  'jar-and-container': ['Dockerfile', 'FROM'],
  'final-interview': [tests + 'OrdersApplicationTest.java', '    @Test', '    @Test\n    void checksHttpSecurity'],
};
