import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, catchError, map, of, startWith, switchMap } from 'rxjs';
import { HeroesErrorResponse, HeroesService, isNotFound } from '../../shared/services/heroes.service';
import { Hero } from '../../shared/interfaces';
import { HeroPhotoDirective } from '../../shared/hero-photo.directive';
import { KnownValuePipe } from '../../shared/known-value.pipe';
import { PowerStatsComponent } from '../../shared/components/power-stats/power-stats.component';

type HeroState = { status: 'loading' } | { status: 'found'; hero: Hero } | { status: 'not-found' } | { status: 'failed' };

function isError(response: Hero | HeroesErrorResponse): response is HeroesErrorResponse {
	return response.response === 'error';
}

function errorState(response: HeroesErrorResponse): HeroState {
	return { status: isNotFound(response) ? 'not-found' : 'failed' };
}

@Component({
	selector: 'app-hero-info-page',
	imports: [HeroPhotoDirective, KnownValuePipe, PowerStatsComponent],
	templateUrl: './hero-info-page.component.html',
	styleUrls: ['./hero-info-page.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeroInfoPageComponent {
	private readonly heroesService = inject(HeroesService);
	private readonly location = inject(Location);
	private readonly router = inject(Router);

	/** The hero from the URL (an id, or a name in battle history and old links), or why there is none yet. */
	public readonly state = toSignal(
		inject(ActivatedRoute).params.pipe(
			switchMap(params =>
				this.findHero(params['hero']).pipe(
					catchError(() => of<HeroState>({ status: 'failed' })),
					startWith<HeroState>({ status: 'loading' })
				)
			)
		),
		{ initialValue: { status: 'loading' } as HeroState }
	);

	private findHero(idOrName: string): Observable<HeroState> {
		if (/^\d+$/.test(idOrName)) {
			return this.heroesService
				.getById(Number(idOrName))
				.pipe(map(response => (isError(response) ? errorState(response) : { status: 'found', hero: response })));
		}
		// Old links have "_" for a space.
		const name = idOrName.replaceAll('_', ' ').trim();

		return this.heroesService.getByName(name).pipe(
			map((response): HeroState => {
				if (response.response === 'error') {
					return errorState(response);
				}
				// "Superman" also finds "Cyborg Superman", which comes first: prefer the exact name.
				const hero = response.results.find(found => found.name.toLowerCase() === name.toLowerCase()) ?? response.results.at(0);

				return hero ? { status: 'found', hero } : { status: 'not-found' };
			})
		);
	}

	/** Back to the previous page of the app; a page opened by a direct link goes to the search. */
	public back(): void {
		if (this.router.lastSuccessfulNavigation()?.previousNavigation) {
			this.location.back();
		} else {
			void this.router.navigate(['/user', 'search']);
		}
	}
}
