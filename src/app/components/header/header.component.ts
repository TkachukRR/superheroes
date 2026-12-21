import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../shared/services/auth.service';
import { UserSessionService } from '../../shared/services/user-session.service';

@Component({
	selector: 'app-header',
	imports: [RouterLink, RouterLinkActive],
	templateUrl: './header.component.html',
	styleUrls: ['./header.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeaderComponent {
	private readonly auth = inject(AuthService);

	public readonly progress = inject(UserSessionService).progress;

	/** The login page has no menu; a guest on the public leaderboard gets a short one. */
	public readonly menu = toSignal(
		inject(Router).events.pipe(
			filter(event => event instanceof NavigationEnd),
			map(event => (event.urlAfterRedirects.startsWith('/login') ? 'none' : this.auth.checkAuthenticated() ? 'user' : 'guest'))
		),
		{ initialValue: 'none' }
	);

	public logout(): void {
		void this.auth.logout();
	}
}
