package com.grocerly.identity.infrastructure;

import com.grocerly.identity.application.IdentityService;
import com.grocerly.identity.domain.Household;
import com.grocerly.shared.AuthenticatedUser;
import com.grocerly.shared.HouseholdRole;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/households")
public class HouseholdController {

    private final IdentityService identityService;

    public HouseholdController(IdentityService identityService) {
        this.identityService = identityService;
    }

    public record CreateHouseholdRequest(@NotBlank String name) {
    }

    public record RenameHouseholdRequest(@NotBlank String name) {
    }

    public record InviteMemberRequest(@NotBlank @Email String email, @NotNull HouseholdRole role) {
    }

    public record UpdateMemberRoleRequest(@NotNull HouseholdRole role) {
    }

    @GetMapping
    public List<IdentityService.HouseholdSummary> list() {
        AuthenticatedUser user = identityService.requireCurrentUser();
        return identityService.listMyHouseholds(user);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Household create(@Valid @RequestBody CreateHouseholdRequest request) {
        AuthenticatedUser user = identityService.requireCurrentUser();
        return identityService.createHousehold(user, request.name());
    }

    @GetMapping("/{householdId}")
    public Household get(@PathVariable String householdId) {
        AuthenticatedUser user = identityService.requireCurrentUser();
        return identityService.getHousehold(user, householdId);
    }

    @PatchMapping("/{householdId}")
    public Household rename(@PathVariable String householdId, @Valid @RequestBody RenameHouseholdRequest request) {
        AuthenticatedUser user = identityService.requireCurrentUser();
        return identityService.renameHousehold(user, householdId, request.name());
    }

    @DeleteMapping("/{householdId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String householdId) {
        AuthenticatedUser user = identityService.requireCurrentUser();
        identityService.deleteHousehold(user, householdId);
    }

    @PostMapping("/{householdId}/members")
    @ResponseStatus(HttpStatus.CREATED)
    public Household inviteMember(@PathVariable String householdId, @Valid @RequestBody InviteMemberRequest request) {
        AuthenticatedUser user = identityService.requireCurrentUser();
        return identityService.addOrInviteMember(user, householdId, request.email(), request.role());
    }

    @PutMapping("/{householdId}/members/{memberUserId}")
    public Household updateMemberRole(
            @PathVariable String householdId,
            @PathVariable String memberUserId,
            @Valid @RequestBody UpdateMemberRoleRequest request
    ) {
        AuthenticatedUser user = identityService.requireCurrentUser();
        return identityService.updateMemberRole(user, householdId, memberUserId, request.role());
    }

    @DeleteMapping("/{householdId}/members/{memberUserId}")
    public Household removeMember(@PathVariable String householdId, @PathVariable String memberUserId) {
        AuthenticatedUser user = identityService.requireCurrentUser();
        return identityService.removeMember(user, householdId, memberUserId);
    }
}
