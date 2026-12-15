import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { FormControl, FormGroup, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { HeroesService } from '../../shared/services/heroes.service';
import { MessageService } from '../../shared/services/message.service';
import { NgClass } from '@angular/common';
import { KeyboardComponent } from '../../shared/components/keyboard/keyboard.component';
import { HeroesPageComponent } from '../heroes-page/heroes-page.component';

@Component({
	selector: 'app-hero-search-page',
	imports: [FormsModule, ReactiveFormsModule, NgClass, KeyboardComponent, HeroesPageComponent],
	templateUrl: './hero-search-page.component.html',
	styleUrls: ['./hero-search-page.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeroSearchPageComponent implements OnInit {
	heroesService = inject(HeroesService);
	message = inject(MessageService);

	public searchForm!: FormGroup;
	public keyboardVisible = false;
	public _keyboardButtonValue = 'A';
	/** The last name searched for, so "Try again" repeats it even after the input was cleared. */
	public lastSearch = '';

	public ngOnInit(): void {
		this.heroesService.loading.set(false);
		this.heroesService.isSuccessfulSearch.set(false);

		this.searchForm = new FormGroup({
			searchInput: new FormControl('super', [Validators.required, Validators.pattern(/^[a-zA-Z]+$/)])
		});
		void this.searchHero();
		this.searchForm.reset();
	}

	public async searchHero(inputValue: string = this.searchForm.controls?.['searchInput'].value) {
		this.lastSearch = inputValue;
		const found = await this.heroesService.search(inputValue);
		if (!found) {
			this.message.warning(this.heroesService.searchWarning(inputValue));
		}
	}

	public toggleShowKeyboard() {
		this.keyboardVisible = !this.keyboardVisible;
	}

	public onResentSearch(recentSearch: string) {
		this.searchForm.setValue({ ['searchInput']: recentSearch });
		void this.searchHero();
	}

	public setKeyboardButtonName(buttonValue: string) {
		this._keyboardButtonValue = buttonValue;
		this.toggleShowKeyboard();
	}
}
