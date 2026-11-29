package br.com.stepup.nutrition;

import br.com.stepup.common.exception.UnauthorizedException;
import br.com.stepup.nutrition.NutritionDtos.ProfileUpdate;
import br.com.stepup.nutrition.NutritionDtos.ProfileView;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Perfil profissional do nutricionista autenticado (sempre pelo id do token). */
@Service
@Transactional
public class NutritionistProfileService {

    private final NutritionistProfileRepository profiles;
    private final UserRepository users;

    public NutritionistProfileService(NutritionistProfileRepository profiles, UserRepository users) {
        this.profiles = profiles;
        this.users = users;
    }

    @Transactional(readOnly = true)
    public ProfileView get(Long userId) {
        return view(load(userId), profiles.findById(userId).orElse(null));
    }

    public ProfileView update(Long userId, ProfileUpdate req) {
        User user = load(userId);
        NutritionistProfile profile = profiles.findById(userId).orElseGet(() -> new NutritionistProfile(userId));
        profile.update(blankToNull(req.councilRegistration()), blankToNull(req.about()));
        return view(user, profiles.saveAndFlush(profile));
    }

    private User load(Long userId) {
        return users.findById(userId).orElseThrow(() -> new UnauthorizedException("Usuário não encontrado"));
    }

    /** registrationVerified é sempre false: o registro é autodeclarado (não há verificação oficial). */
    private static ProfileView view(User user, NutritionistProfile profile) {
        return new ProfileView(user.getId(), user.getName(), user.getUsername(),
                profile == null ? null : profile.getCouncilRegistration(), false,
                profile == null ? null : profile.getAbout(), profile == null ? null : profile.getUpdatedAt());
    }

    private static String blankToNull(String value) {
        if (value == null) return null;
        String trimmed = value.strip().replaceAll("\\s+", " ");
        return trimmed.isEmpty() ? null : trimmed;
    }
}
