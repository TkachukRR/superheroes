import { Component, OnInit, ChangeDetectionStrategy, inject, output } from '@angular/core';
import { HeroesService } from '../../services/heroes.service';
import { MessageService } from '../../services/message.service';

@Component({
	selector: 'app-keyboard',
	templateUrl: './keyboard.component.html',
	styleUrls: ['./keyboard.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class KeyboardComponent implements OnInit {
	private hero = inject(HeroesService);
	private message = inject(MessageService);

	public keys: string[] = [];
	public readonly displayKeyValue = output<string>();

	public ngOnInit() {
		this.generateKeyboardKeys();
	}

	public generateKeyboardKeys() {
		for (let i = 65; i <= 90; i++) {
			this.keys.push(String.fromCharCode(i));
		}
	}

	public searchHeroByFirstLetter(key: string) {
		this.displayKeyValue.emit(key);
		void this.hero.search(key, key).then(found => {
			if (!found) {
				this.message.warning(this.hero.searchWarning(key));
			}
		});
	}
}
