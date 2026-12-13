import { Component, inject } from '@angular/core';
import { rxActions } from '@rx-angular/state/actions';
import { AuthEffects } from '../../auth/auth.effects';
import { RouterLink } from '@angular/router';
import { rxEffects } from '@rx-angular/state/effects';
import { AccountState } from '../../state/account.state';
import { toSignal } from '@angular/core/rxjs-interop';

@Component({
  imports: [RouterLink],
  selector: 'ct-account-menu',
  templateUrl: './account-menu.component.html',
  styleUrl: './account-menu.component.scss',
})
export default class AccountMenuComponent {
  private readonly authEffects = inject(AuthEffects);
  private readonly accountState = inject(AccountState);
  protected readonly loggedIn = toSignal(this.accountState.loggedIn$);

  ui = rxActions<{ signOut: Event; signIn: Event }>();

  constructor() {
    rxEffects(({ register }) => {
      register(this.ui.signOut$, this.authEffects.signOut);
      register(this.ui.signIn$, this.authEffects.signInStart);
    });
  }
}
