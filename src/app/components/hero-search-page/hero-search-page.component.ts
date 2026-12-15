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

	public ngOnInit(): void {
		this.searchForm = new FormGroup({
			searchInput: new FormControl('super', [Validators.required, Validators.pattern(/^[a-zA-Z]+$/)])
		});
		// Coming back to the page keeps the last results instead of starting over with "super".
		if (this.heroesService.isSuccessfulSearch() && !this.heroesService.loading()) {
			this.searchForm.reset();

			return;
		}
		this.heroesService.loading.set(false);
		this.heroesService.isSuccessfulSearch.set(false);
		void this.searchHero();
		this.searchForm.reset();
	}

	public async searchHero() {
		const inputValue = this.searchForm.controls?.['searchInput'].value;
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
		this.toggleShowKeyboard();
	}
}
