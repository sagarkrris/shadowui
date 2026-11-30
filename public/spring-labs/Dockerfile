FROM eclipse-temurin:21-jre
WORKDIR /app
COPY target/spring-orders-1.0.0.jar orders.jar
ENV SERVER_ADDRESS=0.0.0.0
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "orders.jar"]
