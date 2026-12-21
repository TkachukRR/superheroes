import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../shared/services/auth.service';

@Component({
	selector: 'app-header',
	imports: [RouterLink, RouterLinkActive],
	templateUrl: './header.component.html',
	styleUrls: ['./header.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeaderComponent {
	private readonly auth = inject(AuthService);

	/** The menu leads nowhere before sign-in, so the login page hides it. */
	public readonly onLoginPage = toSignal(
		inject(Router).events.pipe(
			filter(event => event instanceof NavigationEnd),
			map(event => event.urlAfterRedirects.startsWith('/login'))
		),
		{ initialValue: true }
	);

	public logout(): void {
		void this.auth.logout();
	}
}
