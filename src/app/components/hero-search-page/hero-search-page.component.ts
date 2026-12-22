import { Component, OnInit, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { HeroesService } from '../../shared/services/heroes.service';
import { MessageService } from '../../shared/services/message.service';
import { KeyboardComponent } from '../../shared/components/keyboard/keyboard.component';
import { HeroesListComponent } from '../heroes-list/heroes-list.component';

/** Hero names have letters, digits, spaces and marks like in "Spider-Man", "Ra's Al Ghul" or "Bling!". */
export const HERO_NAME_PATTERN = /^[\w .,'!()-]*[a-zA-Z0-9][\w .,'!()-]*$/;
/** The API's limit. */
export const MAX_SEARCH_LENGTH = 50;

@Component({
	selector: 'app-hero-search-page',
	imports: [ReactiveFormsModule, KeyboardComponent, HeroesListComponent],
	templateUrl: './hero-search-page.component.html',
	styleUrls: ['./hero-search-page.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeroSearchPageComponent implements OnInit {
	private readonly heroesService = inject(HeroesService);
	private readonly message = inject(MessageService);

	public readonly searchForm = new FormGroup({
		searchInput: new FormControl('super', {
			nonNullable: true,
			validators: [Validators.required, Validators.pattern(HERO_NAME_PATTERN)]
		})
	});
	protected readonly maxSearchLength = MAX_SEARCH_LENGTH;
	protected readonly search = this.heroesService.search;
	protected readonly recentSearches = this.heroesService.recentSearches;
	protected readonly keyboardVisible = signal(false);
	/** The letter on the button that opens the keyboard. */
	protected readonly letter = signal('A');

	public ngOnInit(): void {
		// Coming back to the page keeps the last results instead of starting over with "super".
		if (this.search().status === 'found') {
			this.searchForm.setValue({ searchInput: this.heroesService.lastSearchName() });

			return;
		}
		this.searchByName();
	}

	protected searchByName(): void {
		void this.warnIfNotFound(this.heroesService.searchByName(this.searchForm.getRawValue().searchInput.trim()));
	}

	protected searchByLetter(letter: string): void {
		this.letter.set(letter);
		this.keyboardVisible.set(false);
		// The results are now by letter, not by the typed name.
		this.searchForm.reset({ searchInput: '' });
		void this.warnIfNotFound(this.heroesService.searchByLetter(letter));
	}

	protected repeatSearch(name: string): void {
		this.searchForm.setValue({ searchInput: name });
		this.searchByName();
	}

	/** Repeats the failed request, whether it came from the form or the on-screen keyboard. */
	protected retrySearch(): void {
		void this.warnIfNotFound(this.heroesService.retryLastSearch());
	}

	protected toggleKeyboard(): void {
		this.keyboardVisible.update(visible => !visible);
	}

	private async warnIfNotFound(search: Promise<boolean>): Promise<void> {
		if (!(await search)) {
			this.message.warning(this.heroesService.searchWarning());
		}
	}
}
