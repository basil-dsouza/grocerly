package com.grocerly.identity.application;

import com.grocerly.identity.CurrentUserProvider;
import com.grocerly.identity.HouseholdAccessApi;
import com.grocerly.identity.domain.Household;
import com.grocerly.identity.domain.HouseholdMember;
import com.grocerly.identity.domain.UserAccount;
import com.grocerly.shared.AuthenticatedUser;
import com.grocerly.shared.BadRequestException;
import com.grocerly.shared.ConflictException;
import com.grocerly.shared.ForbiddenException;
import com.grocerly.shared.HouseholdRole;
import com.grocerly.shared.ResourceNotFoundException;
import com.grocerly.shared.UnauthorizedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class IdentityService implements HouseholdAccessApi, CurrentUserProvider {

    private final UserRepository userRepository;
    private final HouseholdRepository householdRepository;

    public IdentityService(UserRepository userRepository, HouseholdRepository householdRepository) {
        this.userRepository = userRepository;
        this.householdRepository = householdRepository;
    }

    @Override
    public AuthenticatedUser requireCurrentUser() {
        return getCurrentUserOptional()
                .orElseThrow(() -> new UnauthorizedException("Authentication required"));
    }

    @Override
    public Optional<AuthenticatedUser> getCurrentUserOptional() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated() && auth.getPrincipal() instanceof AuthenticatedUser user) {
            return Optional.of(user);
        }
        return Optional.empty();
    }

    public UserAccount upsertOAuthUser(String googleSub, String email, String displayName) {
        String normalizedEmail = email.trim().toLowerCase();
        Optional<UserAccount> existingBySub = userRepository.findByGoogleSub(googleSub);
        if (existingBySub.isPresent()) {
            UserAccount current = existingBySub.get();
            UserAccount updated = new UserAccount(
                    current.userId(),
                    googleSub,
                    normalizedEmail,
                    displayName != null && !displayName.isBlank() ? displayName.trim() : current.displayName(),
                    current.superAdmin(),
                    current.memberships()
            );
            userRepository.save(updated);
            return updated;
        }

        Optional<UserAccount> existingByEmail = userRepository.findByEmail(normalizedEmail);
        if (existingByEmail.isPresent()) {
            UserAccount current = existingByEmail.get();
            UserAccount linked = new UserAccount(
                    current.userId(),
                    googleSub,
                    normalizedEmail,
                    displayName != null && !displayName.isBlank() ? displayName.trim() : current.displayName(),
                    current.superAdmin(),
                    current.memberships()
            );
            userRepository.save(linked);
            return linked;
        }

        String userId = "usr-" + UUID.randomUUID().toString().substring(0, 12);
        UserAccount created = new UserAccount(
                userId,
                googleSub,
                normalizedEmail,
                displayName != null && !displayName.isBlank() ? displayName.trim() : normalizedEmail,
                false,
                new LinkedHashMap<>()
        );
        userRepository.save(created);
        return created;
    }

    public List<HouseholdSummary> listMyHouseholds(AuthenticatedUser user) {
        UserAccount account = userRepository.findById(user.userId())
                .orElse(new UserAccount(user.userId(), "", user.email(), user.displayName(), user.superAdmin(), Map.of()));
        List<HouseholdSummary> results = new ArrayList<>();
        for (Map.Entry<String, HouseholdRole> entry : account.memberships().entrySet()) {
            householdRepository.findById(entry.getKey()).ifPresent(hh -> {
                HouseholdMember member = hh.members().get(user.userId());
                HouseholdRole effectiveRole = member != null ? member.role() : entry.getValue();
                results.add(new HouseholdSummary(
                        hh.householdId(),
                        hh.name(),
                        effectiveRole,
                        hh.members().size(),
                        hh.attachedStoreIds()
                ));
            });
        }
        return results;
    }

    public Household createHousehold(AuthenticatedUser creator, String name) {
        if (name == null || name.isBlank()) {
            throw new BadRequestException("Household name is required");
        }
        String householdId = "hh-" + UUID.randomUUID().toString().substring(0, 12);
        HouseholdMember adminMember = new HouseholdMember(
                creator.userId(),
                creator.email(),
                creator.displayName(),
                HouseholdRole.ADMIN
        );
        Map<String, HouseholdMember> members = new LinkedHashMap<>();
        members.put(creator.userId(), adminMember);

        Household hh = new Household(
                householdId,
                name.trim(),
                creator.userId(),
                Instant.now(),
                members,
                List.of()
        );
        householdRepository.save(hh);
        userRepository.setMembership(creator.userId(), householdId, HouseholdRole.ADMIN);
        return hh;
    }

    public Household getHousehold(AuthenticatedUser user, String householdId) {
        requireRole(user.userId(), householdId, HouseholdRole.SHOPPER);
        return householdRepository.findById(householdId)
                .orElseThrow(() -> new ResourceNotFoundException("Household not found"));
    }

    public Household renameHousehold(AuthenticatedUser user, String householdId, String newName) {
        requireRole(user.userId(), householdId, HouseholdRole.ADMIN);
        if (newName == null || newName.isBlank()) {
            throw new BadRequestException("Household name is required");
        }
        householdRepository.updateName(householdId, newName.trim());
        return householdRepository.findById(householdId)
                .orElseThrow(() -> new ResourceNotFoundException("Household not found"));
    }

    public void deleteHousehold(AuthenticatedUser user, String householdId) {
        requireRole(user.userId(), householdId, HouseholdRole.ADMIN);
        Household hh = householdRepository.findById(householdId)
                .orElseThrow(() -> new ResourceNotFoundException("Household not found"));
        for (String memberUserId : hh.members().keySet()) {
            userRepository.removeMembership(memberUserId, householdId);
        }
        householdRepository.delete(householdId);
    }

    public Household addOrInviteMember(AuthenticatedUser actor, String householdId, String email, HouseholdRole role) {
        requireRole(actor.userId(), householdId, HouseholdRole.ADMIN);
        if (email == null || email.isBlank()) {
            throw new BadRequestException("Member email is required");
        }
        if (role == null) {
            throw new BadRequestException("Member role is required");
        }
        String normalizedEmail = email.trim().toLowerCase();
        UserAccount invitee = userRepository.findByEmail(normalizedEmail)
                .orElseGet(() -> {
                    String newId = "usr-" + UUID.randomUUID().toString().substring(0, 12);
                    UserAccount placeholder = new UserAccount(
                            newId,
                            "",
                            normalizedEmail,
                            normalizedEmail.split("@")[0],
                            false,
                            new LinkedHashMap<>()
                    );
                    userRepository.save(placeholder);
                    return placeholder;
                });

        HouseholdMember member = new HouseholdMember(
                invitee.userId(),
                invitee.email(),
                invitee.displayName(),
                role
        );
        householdRepository.putMember(householdId, member);
        userRepository.setMembership(invitee.userId(), householdId, role);

        return householdRepository.findById(householdId)
                .orElseThrow(() -> new ResourceNotFoundException("Household not found"));
    }

    public Household updateMemberRole(AuthenticatedUser actor, String householdId, String memberUserId, HouseholdRole newRole) {
        requireRole(actor.userId(), householdId, HouseholdRole.ADMIN);
        if (newRole == null) {
            throw new BadRequestException("Role is required");
        }
        Household hh = householdRepository.findById(householdId)
                .orElseThrow(() -> new ResourceNotFoundException("Household not found"));
        HouseholdMember existing = hh.members().get(memberUserId);
        if (existing == null) {
            throw new ResourceNotFoundException("Member not found in household");
        }
        if (existing.role() == HouseholdRole.ADMIN && newRole != HouseholdRole.ADMIN && hh.adminCount() <= 1) {
            throw new ConflictException("LAST_ADMIN", "Cannot demote the last ADMIN of a household");
        }
        HouseholdMember updated = new HouseholdMember(existing.userId(), existing.email(), existing.displayName(), newRole);
        householdRepository.putMember(householdId, updated);
        userRepository.setMembership(memberUserId, householdId, newRole);
        return householdRepository.findById(householdId)
                .orElseThrow(() -> new ResourceNotFoundException("Household not found"));
    }

    public Household removeMember(AuthenticatedUser actor, String householdId, String memberUserId) {
        requireRole(actor.userId(), householdId, HouseholdRole.ADMIN);
        Household hh = householdRepository.findById(householdId)
                .orElseThrow(() -> new ResourceNotFoundException("Household not found"));
        HouseholdMember existing = hh.members().get(memberUserId);
        if (existing == null) {
            throw new ResourceNotFoundException("Member not found in household");
        }
        if (existing.role() == HouseholdRole.ADMIN && hh.adminCount() <= 1) {
            throw new ConflictException("LAST_ADMIN", "Cannot remove the last ADMIN from a household");
        }
        householdRepository.removeMember(householdId, memberUserId);
        userRepository.removeMembership(memberUserId, householdId);
        return householdRepository.findById(householdId)
                .orElseThrow(() -> new ResourceNotFoundException("Household not found"));
    }

    @Override
    public HouseholdRole requireRole(String userId, String householdId, HouseholdRole minimumRole) {
        HouseholdRole actual = getRole(userId, householdId)
                .orElseThrow(() -> new ForbiddenException("You do not have access to this household"));
        if (!actual.atLeast(minimumRole)) {
            throw new ForbiddenException("Role " + minimumRole + " or higher is required for this action");
        }
        return actual;
    }

    @Override
    public Optional<HouseholdRole> getRole(String userId, String householdId) {
        return householdRepository.findById(householdId)
                .map(hh -> hh.members().get(userId))
                .map(HouseholdMember::role);
    }

    @Override
    public boolean isMember(String userId, String householdId) {
        return getRole(userId, householdId).isPresent();
    }

    @Override
    public String getHouseholdName(String householdId) {
        return householdRepository.findById(householdId)
                .map(Household::name)
                .orElseThrow(() -> new ResourceNotFoundException("Household not found"));
    }

    @Override
    public List<String> getAttachedStoreIds(String householdId) {
        return householdRepository.findById(householdId)
                .map(Household::attachedStoreIds)
                .orElse(List.of());
    }

    @Override
    public List<String> getMemberHouseholdIds(String userId) {
        return userRepository.findById(userId)
                .map(u -> List.copyOf(u.memberships().keySet()))
                .orElse(List.of());
    }

    @Override
    public void attachStoreToHousehold(String householdId, String storeId) {
        householdRepository.addAttachedStore(householdId, storeId);
    }

    @Override
    public void detachStoreFromHousehold(String householdId, String storeId) {
        householdRepository.removeAttachedStore(householdId, storeId);
    }

    public record HouseholdSummary(
            String householdId,
            String name,
            HouseholdRole myRole,
            int memberCount,
            List<String> attachedStoreIds
    ) {
    }
}
