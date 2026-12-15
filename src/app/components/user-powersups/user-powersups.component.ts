import { Component, ChangeDetectionStrategy, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UserSessionService } from '../../shared/services/user-session.service';

@Component({
	selector: 'app-user-powersups',
	imports: [RouterLink],
	templateUrl: './user-powersups.component.html',
	styleUrls: ['./user-powersups.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserPowersupsComponent {
	private userService = inject(UserSessionService);

	public readonly availablePowerups = computed(() => this.userService.getPowerups());
}
