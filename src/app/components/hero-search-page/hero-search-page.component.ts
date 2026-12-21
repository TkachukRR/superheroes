import { Component, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { FormControl, FormGroup, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { HeroesService } from '../../shared/services/heroes.service';
import { MessageService } from '../../shared/services/message.service';
import { NgClass } from '@angular/common';
import { KeyboardComponent } from '../../shared/components/keyboard/keyboard.component';
import { HeroesPageComponent } from '../heroes-page/heroes-page.component';

/** Hero names have letters, digits, spaces and marks like in "Spider-Man", "Ra's Al Ghul" or "Bling!". */
export const HERO_NAME_PATTERN = /^[\w .,'!()-]*[a-zA-Z0-9][\w .,'!()-]*$/;
/** The API's limit. */
export const MAX_SEARCH_LENGTH = 50;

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
	public readonly maxSearchLength = MAX_SEARCH_LENGTH;
	public keyboardVisible = false;
	public _keyboardButtonValue = 'A';

	public ngOnInit(): void {
		this.searchForm = new FormGroup({
			searchInput: new FormControl('super', [Validators.required, Validators.pattern(HERO_NAME_PATTERN)])
		});
		// Coming back to the page keeps the last results instead of starting over with "super".
		if (this.heroesService.isSuccessfulSearch() && !this.heroesService.loading()) {
			this.searchForm.setValue({ searchInput: this.heroesService.lastSearchName() });

			return;
		}
		this.heroesService.loading.set(false);
		this.heroesService.isSuccessfulSearch.set(false);
		void this.searchHero();
	}

	public async searchHero() {
		const inputValue = this.searchForm.controls['searchInput'].value.trim();
		const found = await this.heroesService.search(inputValue);
		if (!found) {
			this.message.warning(this.heroesService.searchWarning(inputValue));
		}
	}

	/** Repeats the failed request, whether it came from the form or the on-screen keyboard. */
	public async retrySearch() {
		if (!(await this.heroesService.retryLastSearch())) {
			this.message.warning(this.heroesService.searchWarning());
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
		// The results are now by letter, not by the typed name.
		this.searchForm.reset({ searchInput: '' });
		this.toggleShowKeyboard();
	}
}
