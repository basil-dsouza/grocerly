package com.grocerly.shared;

import com.google.api.gax.grpc.InstantiatingGrpcChannelProvider;
import com.google.cloud.NoCredentials;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.FirestoreOptions;
import io.grpc.ManagedChannelBuilder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class FirestoreConfig {

    private static final Logger log = LoggerFactory.getLogger(FirestoreConfig.class);

    @Bean(destroyMethod = "close")
    public Firestore firestore(
            @Value("${grocerly.firestore.project-id:grocerly-local}") String projectId,
            @Value("${grocerly.firestore.emulator-host:}") String emulatorHost
    ) {
        String effectiveEmulator = (emulatorHost != null && !emulatorHost.isBlank())
                ? emulatorHost.trim()
                : System.getenv("FIRESTORE_EMULATOR_HOST");

        if (effectiveEmulator != null && !effectiveEmulator.isBlank()) {
            log.info("Connecting Firestore client to EMULATOR at {} (project={})", effectiveEmulator, projectId);
            return FirestoreOptions.newBuilder()
                    .setProjectId(projectId)
                    .setHost(effectiveEmulator)
                    .setEmulatorHost(effectiveEmulator)
                    .setChannelProvider(
                            InstantiatingGrpcChannelProvider.newBuilder()
                                    .setEndpoint(effectiveEmulator)
                                    .setChannelConfigurator(ManagedChannelBuilder::usePlaintext)
                                    .build()
                    )
                    .setCredentials(NoCredentials.getInstance())
                    .build()
                    .getService();
        }

        log.info("Connecting Firestore client to Cloud Firestore via ADC (project={})", projectId);
        return FirestoreOptions.newBuilder()
                .setProjectId(projectId)
                .build()
                .getService();
    }
}
