import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FightResult, Hero, HeroPowerStats, PendingBattle } from '../../shared/interfaces';
import { PowerupsNames } from '../../shared/powersups.enums';
import { HeroesService } from '../../shared/services/heroes.service';
import { MessageService } from '../../shared/services/message.service';
import { UserSessionService } from '../../shared/services/user-session.service';
import { statValue, statsTotal } from '../../shared/power-stats';
import { FighterComponent } from '../fighter/fighter.component';
import { FightersComparisonComponent } from '../fighters-comparison/fighters-comparison.component';
import { TimerComponent } from '../timer/timer.component';
import { HeroPhotoDirective } from '../../shared/hero-photo.directive';

/** Every power-up adds this much to its stat (the API's PowerupBonus). */
const POWERUP_BONUS = 10;

/**
 * The server picks the opponent and decides the fight (ADR 0010); this page shows both.
 * Power-ups chosen here are only sent, and spent, with the fight.
 */
@Component({
	selector: 'app-battle-page',
	imports: [FighterComponent, FightersComparisonComponent, TimerComponent, UpperCasePipe, RouterLink, HeroPhotoDirective],
	templateUrl: './battle-page.component.html',
	styleUrls: ['./battle-page.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class BattlePageComponent implements OnInit {
	private readonly userSession = inject(UserSessionService);
	private readonly heroesService = inject(HeroesService);
	private readonly message = inject(MessageService);

	private readonly baseHero = signal<Hero | undefined>(undefined);
	private readonly battle = signal<PendingBattle | undefined>(undefined);
	/** Power stat → power-ups chosen for this fight. */
	private readonly chosen = signal<Partial<Record<PowerupsNames, number>>>({});
	/** Requests in flight, so "Try again" repeats only the one that failed. */
	private heroLoading = false;
	private battleLoading = false;

	/** The hero with the chosen power-ups added to the stats. */
	public readonly hero = computed(() => {
		const hero = this.baseHero();

		return hero && { ...hero, powerstats: addBonuses(hero.powerstats, this.chosen()) };
	});
	public readonly opponent = computed(() => this.battle()?.opponent);
	public readonly fightersLoaded = computed(() => !!this.hero() && !!this.opponent());
	/** The sums of the stats; the server adds a random 0–100 to each (ADR 0010). */
	public readonly heroTotal = computed(() => statsTotal(this.hero()?.powerstats));
	public readonly opponentTotal = computed(() => statsTotal(this.opponent()?.powerstats));
	/** True when a fighter could not be loaded; the page offers to try again instead of spinning forever. */
	public readonly loadFailed = signal(false);
	/** The user's power-ups without the ones already chosen for this fight. */
	public readonly powerups = computed(() =>
		this.userSession
			.getPowerups()
			.map(powerup => ({ ...powerup, quantity: Math.max(0, powerup.quantity - (this.chosen()[powerup.powerName] ?? 0)) }))
	);

	public readonly fighting = signal(false);
	public readonly showTimer = signal(false);
	private readonly fightResult = signal<FightResult | undefined>(undefined);
	/** The result, once the countdown is over too. */
	public readonly result = computed(() => (this.showTimer() ? undefined : this.fightResult()));
	public readonly winner = computed(() => {
		const battle = this.result()?.battle;

		return !battle || battle.draw ? undefined : battle.win ? this.hero() : this.opponent();
	});
	public readonly rewards = computed(() =>
		this.result()
			?.rewards.map(reward => reward.title)
			.join(', ')
	);
	public readonly levelUp = signal(false);

	constructor() {
		// Leaving during the countdown must not lose the XP and the power-ups.
		inject(DestroyRef).onDestroy(() => this.finishCountdown());
	}

	public finishCountdown(): void {
		this.showTimer.set(false);
		this.userSession.showHeldFight();
	}

	public ngOnInit(): void {
		this.loadFighters();
	}

	/** Loads whichever fighter is still missing. */
	public loadFighters(): void {
		this.loadFailed.set(false);
		if (!this.baseHero() && !this.heroLoading) {
			this.loadHero();
		}
		if (!this.battle() && !this.battleLoading) {
			void this.loadBattle();
		}
	}

	public choosePowerup(powerName: PowerupsNames): void {
		this.chosen.update(chosen => ({ ...chosen, [powerName]: (chosen[powerName] ?? 0) + 1 }));
	}

	public async fight(): Promise<void> {
		const hero = this.baseHero();
		const battle = this.battle();
		if (!hero || !battle || this.fighting()) {
			return;
		}
		this.fighting.set(true);
		this.showTimer.set(true);
		const level = this.userSession.progress()?.level;
		try {
			const result = await this.userSession.fight(battle.id, hero.id, this.chosen(), true);
			if (!this.showTimer()) {
				this.userSession.showHeldFight();
			}
			this.levelUp.set(level !== undefined && result.level > level);
			this.fightResult.set(result);
		} catch (error) {
			this.showTimer.set(false);
			this.onFightError(error);
		} finally {
			this.fighting.set(false);
		}
	}

	/** A new opponent; power-ups can be chosen again. */
	public fightAgain(): void {
		this.fightResult.set(undefined);
		this.battle.set(undefined);
		this.chosen.set({});
		this.loadFighters();
	}

	private onFightError(error: unknown): void {
		const status = error instanceof HttpErrorResponse ? error.status : 0;
		if (status === 401) {
			return; // The interceptor has opened the login page.
		}
		if (status === 409) {
			this.message.warning('This battle is already over. Here is the next one.');
			this.fightAgain();

			return;
		}
		if (status === 400) {
			this.message.warning('These power-ups are already spent. Choose again.');
			this.chosen.set({});

			return;
		}
		this.message.warning('The server did not answer. Try again in a minute.');
	}

	private loadHero(): void {
		this.heroLoading = true;
		this.heroesService.getById(Number(this.userSession.getSelectedHero())).subscribe({
			next: response => {
				this.heroLoading = false;
				if (response.response === 'success') {
					this.baseHero.set(response);
				} else {
					this.loadFailed.set(true);
				}
			},
			error: () => {
				this.heroLoading = false;
				this.loadFailed.set(true);
			}
		});
	}

	private async loadBattle(): Promise<void> {
		this.battleLoading = true;
		try {
			this.battle.set(await this.userSession.startBattle());
		} catch {
			this.loadFailed.set(true);
		} finally {
			this.battleLoading = false;
		}
	}
}

function addBonuses(stats: HeroPowerStats, chosen: Partial<Record<PowerupsNames, number>>): HeroPowerStats {
	const result = { ...stats };
	for (const name of Object.values(PowerupsNames)) {
		result[name] = String(statValue(stats, name) + (chosen[name] ?? 0) * POWERUP_BONUS);
	}

	return result;
}
