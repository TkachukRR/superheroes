import { ChangeDetectionStrategy, Component, OnInit, computed, signal, inject } from '@angular/core';
import { Hero, AvailablePowerup } from '../../shared/interfaces';
import { PowerupsNames, PowerupsTitles } from '../../shared/powersups.enums';
import { HeroesService } from '../../shared/services/heroes.service';
import { RandomNumberService } from '../../shared/services/random-number.service';
import { UserSessionService } from '../../shared/services/user-session.service';
import {
	MAX_HERO_ID,
	MAX_HERO_RANDOM_POWER,
	MAX_OPPONENT_RANDOM_POWER,
	MAX_POWERUPS_WINNER_GETS,
	MIN_HERO_ID,
	MIN_HERO_RANDOM_POWER,
	MIN_OPPONENT_RANDOM_POWER
} from './battle-page.constants';
/** Every power-up adds this much to its stat (the API's PowerupBonus). */
const POWERUP_BONUS = 10;

import { FighterComponent } from '../fighter/fighter.component';
import { TimerComponent } from '../timer/timer.component';
import { UpperCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

@Component({
	selector: 'app-battle-page',
	imports: [FighterComponent, TimerComponent, UpperCasePipe, RouterLink],
	templateUrl: './battle-page.component.html',
	styleUrls: ['./battle-page.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class BattlePageComponent implements OnInit {
	private userSession = inject(UserSessionService);
	private heroesService = inject(HeroesService);
	private number = inject(RandomNumberService);

	public readonly hero = signal<Hero | undefined>(undefined);
	public readonly opponent = signal<Hero | undefined>(undefined);
	public readonly fightersLoaded = computed(() => !!this.hero() && !!this.opponent());
	public readonly powerups = computed(() => this.userSession.getPowerups());
	public readonly showTimer = signal(false);
	public readonly winner = signal<Hero | undefined>(undefined);
	public readonly showWinner = signal(false);
	public readonly gotPowerups = signal<string[]>([]);
	/** Power-up spends the API has not confirmed yet; the fight waits for them so their bonus counts. */
	public readonly pendingSpends = signal(0);
	/** True when a fighter could not be loaded; the page offers to try again instead of spinning forever. */
	public readonly loadFailed = signal(false);
	/** Requests in flight, so "Try again" retries only the fighter that failed, never one still loading. */
	private heroLoading = false;
	private opponentLoading = false;
	/** Counts fights, so a reward the API stores after "Fight again" is not shown for the next fight. */
	private round = 0;

	public ngOnInit(): void {
		this.loadFighters();
	}

	/** Loads whichever fighter is still missing. */
	public loadFighters(): void {
		this.loadFailed.set(false);
		if (!this.hero() && !this.heroLoading) {
			this.setHero();
		}
		if (!this.opponent() && !this.opponentLoading) {
			this.setOpponent();
		}
	}

	public fight() {
		const hero = this.hero();
		const opponent = this.opponent();
		if (!hero || !opponent || this.pendingSpends()) {
			return;
		}
		const round = ++this.round;
		const heroPower = this.calculatePower(hero);
		const opponentPower = this.calculatePower(opponent);

		const randomHeroPower = this.number.getRandomNumber(MIN_HERO_RANDOM_POWER, MAX_HERO_RANDOM_POWER);
		const randomOpponentPower = this.number.getRandomNumber(MIN_OPPONENT_RANDOM_POWER, MAX_OPPONENT_RANDOM_POWER);

		const totalHeroPower = heroPower + randomHeroPower;
		const totalOpponentPower = opponentPower + randomOpponentPower;
		this.showTimer.set(true);

		if (totalHeroPower > totalOpponentPower) {
			this.winner.set(hero);

			const winnerGetsPowerupsQuantity = this.number.getRandomNumber(0, MAX_POWERUPS_WINNER_GETS);
			const getRandomPowerup = () => {
				const powerupsArray = Object.entries(PowerupsTitles);
				const powerup = powerupsArray[this.number.getRandomNumber(0, powerupsArray.length - 1)];

				return {
					addPowerfull: 10,
					powerName: powerup[0].toLowerCase(),
					quantity: 1,
					title: powerup[1]
				};
			};

			for (let i = 0; i < winnerGetsPowerupsQuantity; i++) {
				const randomPowerup = getRandomPowerup();
				// Announced only once the API has stored it.
				void this.userSession.addPowerup(randomPowerup as AvailablePowerup).then(saved => {
					if (saved && round === this.round) {
						this.gotPowerups.update(titles => [...titles, randomPowerup.title]);
					}
				});
			}
			void this.userSession.addBattle(hero, opponent.name, true);
		}

		if (totalHeroPower < totalOpponentPower) {
			this.winner.set(opponent);
			void this.userSession.addBattle(hero, opponent.name, false);
		}
	}

	/** The bonus counts only after the API has spent the power-up (another tab may have spent the last one). */
	public async addPower(powerupName: PowerupsNames) {
		this.pendingSpends.update(count => count + 1);
		const spent = await this.userSession.usePowerup(powerupName);
		this.pendingSpends.update(count => count - 1);
		if (!spent) {
			return;
		}
		this.hero.update(hero =>
			hero
				? { ...hero, powerstats: { ...hero.powerstats, [powerupName]: `${+hero.powerstats[powerupName] + POWERUP_BONUS}` } }
				: hero
		);
	}

	/** A new opponent; the hero is loaded again too, so the power-up bonuses of the last fight are gone. */
	public fightAgain(): void {
		this.round++;
		this.loadFailed.set(false);
		this.showWinner.set(false);
		this.winner.set(undefined);
		this.gotPowerups.set([]);
		this.hero.set(undefined);
		this.opponent.set(undefined);
		this.setHero();
		this.setOpponent();
	}

	public onTimerFinished() {
		this.showTimer.set(false);
		this.showWinner.set(true);
	}

	private setHero() {
		this.heroLoading = true;
		this.heroesService.getById(Number(this.userSession.getSelectedHero())).subscribe({
			next: response => {
				this.heroLoading = false;
				if (response.response === 'success') {
					this.hero.set(response);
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

	private setOpponent() {
		const randomOpponentId = this.number.getRandomNumber(MIN_HERO_ID, MAX_HERO_ID);

		this.opponentLoading = true;
		this.heroesService.getById(randomOpponentId).subscribe({
			error: () => {
				this.opponentLoading = false;
				this.loadFailed.set(true);
			},
			next: response => {
				this.opponentLoading = false;
				if (response.response !== 'success') {
					this.loadFailed.set(true);

					return;
				}
				const powerstatKeys = Object.values(PowerupsNames);
				powerstatKeys.map(key => {
					if (response.powerstats[key] === 'null') {
						response.powerstats[key] = '0';
					}
				});
				this.opponent.set(response);
			}
		});
	}

	private calculatePower(figter: Hero): number {
		const powers = Object.values(figter.powerstats);
		const totalPower = powers.reduce((total: number, power) => total + +power, 0);

		return totalPower;
	}
}
