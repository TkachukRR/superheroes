import { Directive, ElementRef, inject } from '@angular/core';

const NO_PHOTO = 'assets/images/no-photo.svg';

/** Some photos are missing at the source (superherodb.com); shows a silhouette instead of a broken image. */
@Directive({
	selector: 'img[appHeroPhoto]',
	host: { '(error)': 'showPlaceholder()' }
})
export class HeroPhotoDirective {
	private readonly image = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;

	public showPlaceholder(): void {
		// The placeholder itself may fail too (offline); do not ask for it again and again.
		if (this.image.getAttribute('src') !== NO_PHOTO) {
			this.image.src = NO_PHOTO;
		}
	}
}
