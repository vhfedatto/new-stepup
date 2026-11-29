package br.com.stepup.account;

import br.com.stepup.account.dto.AccountRequest;
import br.com.stepup.account.dto.AccountResponse;
import br.com.stepup.common.exception.UnauthorizedException;
import br.com.stepup.student.StudentRepository;
import br.com.stepup.user.Role;
import br.com.stepup.user.User;
import br.com.stepup.user.UserRepository;
import br.com.stepup.user.UsernameService;
import br.com.stepup.user.Usernames;
import br.com.stepup.workout.WorkoutRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * v1.1.1 — conta do usuário autenticado (personal ou aluno). Sempre pelo id do token: não existe rota com
 * id de outro usuário, então ninguém lê nem altera a conta de outra pessoa por aqui.
 */
@Service
@Transactional
public class AccountService {

    private final UserRepository users;
    private final UsernameService usernames;
    private final StudentRepository links;
    private final WorkoutRepository workouts;

    public AccountService(UserRepository users, UsernameService usernames, StudentRepository links, WorkoutRepository workouts) {
        this.users = users;
        this.usernames = usernames;
        this.links = links;
        this.workouts = workouts;
    }

    @Transactional(readOnly = true)
    public AccountResponse get(Long userId) {
        return view(load(userId));
    }

    public AccountResponse update(Long userId, AccountRequest req) {
        User user = load(userId);
        String wanted = Usernames.normalize(req.username());
        // Manter o @ atual é sempre aceito (contas antigas podem ter um username que hoje seria reservado).
        String username = wanted.equals(user.getUsername()) ? user.getUsername() : usernames.requireAvailable(wanted);
        user.updateAccount(req.name().trim(), username);
        return view(users.saveAndFlush(user));
    }

    private User load(Long userId) {
        return users.findById(userId).orElseThrow(() -> new UnauthorizedException("Usuário não encontrado"));
    }

    private AccountResponse view(User user) {
        AccountResponse.PersonalSummary summary = user.getRole() == Role.PERSONAL
                ? new AccountResponse.PersonalSummary(links.countByPersonalIdAndActiveTrue(user.getId()),
                        workouts.countByPersonalIdAndActiveTrueAndStudentActiveTrue(user.getId()))
                : null;
        return AccountResponse.from(user, summary);
    }
}
