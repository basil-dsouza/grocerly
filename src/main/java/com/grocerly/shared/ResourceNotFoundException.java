package com.grocerly.shared;

public class ResourceNotFoundException extends DomainException {
    public ResourceNotFoundException(String message) {
        super("NOT_FOUND", message);
    }
}
