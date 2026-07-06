package com.example.auth;

import com.example.auth.service.AuthService;

public class UserController {
    private final AuthService authService;

    public UserController(AuthService authService) {
        this.authService = authService;
    }

    public User login(String email, String password) {
        return authService.authenticate(email, password);
    }
}
