import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { Hero } from '../../shared/interfaces';
import { UpperCasePipe } from '@angular/common';
import { HeroPhotoDirective } from '../../shared/hero-photo.directive';

@Component({
	selector: 'app-fighter',
	imports: [UpperCasePipe, HeroPhotoDirective],
	templateUrl: './fighter.component.html',
	styleUrls: ['./fighter.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class FighterComponent {
	public readonly fighter = input.required<Hero>();
}
