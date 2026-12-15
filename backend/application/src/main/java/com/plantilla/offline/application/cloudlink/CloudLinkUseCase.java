package com.plantilla.offline.application.cloudlink;

public interface CloudLinkUseCase {
    void connect(String cloudUrl, String username, String password, boolean replace);
}