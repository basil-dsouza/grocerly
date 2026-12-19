package com.grocerly.shared;

import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;

/**
 * Unwraps Google API {@link Future} results while restoring interrupt status and converting
 * checked exceptions into unchecked runtime failures.
 */
public final class FirestoreFuture {
    private FirestoreFuture() {
    }

    public static <T> T await(Future<T> future) {
        try {
            return future.get();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for Firestore operation", e);
        } catch (ExecutionException e) {
            Throwable cause = e.getCause();
            if (cause instanceof RuntimeException re) {
                throw re;
            }
            throw new IllegalStateException("Firestore operation failed", cause != null ? cause : e);
        }
    }
}
