import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { HeroesService, isNotFound } from '../../services/heroes.service';
import { Hero } from '../../interfaces';

type HeroState = { status: 'loading' } | { status: 'found'; hero: Hero } | { status: 'not-found' } | { status: 'failed' };

@Component({
	selector: 'app-hero-info-page',
	templateUrl: './hero-info-page.component.html',
	styleUrls: ['./hero-info-page.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeroInfoPageComponent {
	private readonly heroesService = inject(HeroesService);
	private readonly location = inject(Location);
	private readonly router = inject(Router);

	/** The first hero found by the name in the URL, or why there is none yet. */
	public readonly state = toSignal(
		inject(ActivatedRoute).params.pipe(
			switchMap(params =>
				this.heroesService.getByName(params['heroName']).pipe(
					map((response): HeroState => {
						if (response.response === 'error') {
							return isNotFound(response) ? { status: 'not-found' } : { status: 'failed' };
						}
						const hero = response.results[0] as Hero | undefined;

						return hero ? { status: 'found', hero } : { status: 'not-found' };
					}),
					catchError(() => of<HeroState>({ status: 'failed' })),
					startWith<HeroState>({ status: 'loading' })
				)
			)
		),
		{ initialValue: { status: 'loading' } as HeroState }
	);

	/** Back to the previous page of the app; a page opened by a direct link goes to the search. */
	public back(): void {
		if (this.router.lastSuccessfulNavigation()?.previousNavigation) {
			this.location.back();
		} else {
			void this.router.navigate(['/user', 'search']);
		}
	}
}
