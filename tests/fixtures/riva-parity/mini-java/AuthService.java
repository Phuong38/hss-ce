package com.example.auth.service;

public class AuthService {
    public User authenticate(String email, String password) {
        return new User(email);
    }
}

class User {
    String email;
    User(String email) { this.email = email; }
}
