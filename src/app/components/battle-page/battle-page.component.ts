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

@Component({
	selector: 'app-battle-page',
	imports: [FighterComponent, TimerComponent, UpperCasePipe],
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

	public ngOnInit(): void {
		this.setHero();
		this.setOpponent();
	}

	public fight() {
		const hero = this.hero();
		const opponent = this.opponent();
		if (!hero || !opponent) {
			return;
		}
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
				this.gotPowerups.update(titles => [...titles, randomPowerup.title]);
				void this.userSession.addPowerup(randomPowerup as AvailablePowerup);
			}
			void this.userSession.addBattle(hero, opponent.name, true);
		}

		if (totalHeroPower < totalOpponentPower) {
			this.winner.set(opponent);
			void this.userSession.addBattle(hero, opponent.name, false);
		}
	}

	public async addPower(powerupName: PowerupsNames) {
		this.changeStat(powerupName, POWERUP_BONUS);
		// If the API refuses (e.g. another tab spent the last one), the bonus is taken back.
		if (!(await this.userSession.usePowerup(powerupName))) {
			this.changeStat(powerupName, -POWERUP_BONUS);
		}
	}

	private changeStat(powerupName: PowerupsNames, by: number) {
		this.hero.update(hero =>
			hero ? { ...hero, powerstats: { ...hero.powerstats, [powerupName]: `${+hero.powerstats[powerupName] + by}` } } : hero
		);
	}

	public onTimerFinished() {
		this.showTimer.set(false);
		this.showWinner.set(true);
	}

	private setHero() {
		this.heroesService.getById(Number(this.userSession.getSelectedHero())).subscribe(response => {
			if (response.response === 'success') {
				this.hero.set(response);
			}
		});
	}

	private setOpponent() {
		const randomOpponentId = this.number.getRandomNumber(MIN_HERO_ID, MAX_HERO_ID);

		this.heroesService.getById(randomOpponentId).subscribe(response => {
			if (response.response === 'success') {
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
