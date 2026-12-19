package com.grocerly.shared;

public class BadRequestException extends DomainException {
    public BadRequestException(String message) {
        super("BAD_REQUEST", message);
    }
}
