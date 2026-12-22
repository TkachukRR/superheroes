import { ChangeDetectionStrategy, Component, output } from '@angular/core';

const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

/** The on-screen keyboard: one button per letter. */
@Component({
	selector: 'app-keyboard',
	templateUrl: './keyboard.component.html',
	styleUrls: ['./keyboard.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class KeyboardComponent {
	public readonly letterChosen = output<string>();

	protected readonly letters = ALPHABET;
}
