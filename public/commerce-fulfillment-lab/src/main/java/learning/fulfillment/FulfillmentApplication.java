package learning.fulfillment;

import io.micronaut.runtime.Micronaut;

public final class FulfillmentApplication {
    private FulfillmentApplication() {}

    public static void main(String[] args) {
        Micronaut.run(FulfillmentApplication.class, args);
    }
}
