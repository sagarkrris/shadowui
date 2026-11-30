package learning.fulfillment;

import io.micronaut.context.annotation.Bean;
import io.micronaut.context.annotation.Factory;
import jakarta.inject.Singleton;
import javax.sql.DataSource;
import org.hibernate.SessionFactory;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.hibernate.cfg.JdbcSettings;
import org.hibernate.cfg.SchemaToolingSettings;

@Factory
class FulfillmentDatabase {
    @Singleton
    @Bean(preDestroy = "close")
    SessionFactory sessionFactory(DataSource dataSource) {
        return open(dataSource, "validate");
    }

    static SessionFactory open(DataSource dataSource, String schemaAction) {
        var registry = new StandardServiceRegistryBuilder()
                .applySetting(JdbcSettings.JAKARTA_NON_JTA_DATASOURCE, dataSource)
                .applySetting(SchemaToolingSettings.HBM2DDL_AUTO, schemaAction)
                .build();
        try {
            return new MetadataSources(registry).addAnnotatedClass(Fulfillment.class)
                    .buildMetadata().buildSessionFactory();
        } catch (RuntimeException failure) {
            StandardServiceRegistryBuilder.destroy(registry);
            throw failure;
        }
    }
}
