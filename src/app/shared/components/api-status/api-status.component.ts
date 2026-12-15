import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ApiStatusService } from '../../services/api-status.service';

/** One status line while the free API server wakes up or does not answer (ADR 0008). */
@Component({
	selector: 'app-api-status',
	templateUrl: './api-status.component.html',
	styleUrls: ['./api-status.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class ApiStatusComponent {
	protected readonly api = inject(ApiStatusService);
}
