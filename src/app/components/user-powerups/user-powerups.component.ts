import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UserSessionService } from '../../shared/services/user-session.service';

@Component({
	selector: 'app-user-powerups',
	imports: [RouterLink],
	templateUrl: './user-powerups.component.html',
	styleUrls: ['./user-powerups.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserPowerupsComponent {
	public readonly availablePowerups = inject(UserSessionService).powerups;
}
