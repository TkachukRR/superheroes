import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HeroPhotoDirective } from './hero-photo.directive';

@Component({
	selector: 'app-photo-host',
	imports: [HeroPhotoDirective],
	template: '<img appHeroPhoto [src]="url()" alt="Hero" />'
})
class PhotoHostComponent {
	public readonly url = signal('https://img.test/missing.jpg');
}

describe('HeroPhotoDirective', () => {
	it('shows the placeholder when a photo fails, and the next photo after that', async () => {
		const fixture = TestBed.createComponent(PhotoHostComponent);
		await fixture.whenStable();
		const image: HTMLImageElement = fixture.nativeElement.querySelector('img');
		expect(image.getAttribute('src')).toBe('https://img.test/missing.jpg');

		image.dispatchEvent(new Event('error'));
		expect(image.getAttribute('src')).toBe('assets/images/no-photo.svg');

		fixture.componentInstance.url.set('https://img.test/other.jpg');
		await fixture.whenStable();
		expect(image.getAttribute('src')).toBe('https://img.test/other.jpg');
	});
});
