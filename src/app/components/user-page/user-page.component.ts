import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { AuthService } from '../../shared/services/auth.service';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
	selector: 'app-user-page',
	imports: [RouterLink, RouterOutlet],
	templateUrl: './user-page.component.html',
	styleUrls: ['./user-page.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserPageComponent {
	private auth = inject(AuthService);

	public logout() {
		void this.auth.logout();
	}
}
