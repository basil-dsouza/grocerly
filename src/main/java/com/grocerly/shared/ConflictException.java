package com.grocerly.shared;

public class ConflictException extends DomainException {
    public ConflictException(String code, String message) {
        super(code, message);
    }

    public ConflictException(String message) {
        super("CONFLICT", message);
    }
}
