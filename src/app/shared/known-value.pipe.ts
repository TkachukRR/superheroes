import { Pipe, PipeTransform } from '@angular/core';

/** What the SuperHero API sends for a value it does not have. */
const UNKNOWN = ['', '-', 'null', '- lb', '0 lb', '0 kg', '0', '0 cm', "0'0"];

/** Joins the known values of a hero's detail (e.g. height in feet and in cm), or says "Unknown". */
@Pipe({ name: 'knownValue' })
export class KnownValuePipe implements PipeTransform {
	public transform(value: string | string[] | null | undefined): string {
		const known = [value ?? []].flat().filter(item => !UNKNOWN.includes(item.trim()));

		return known.join(' / ') || 'Unknown';
	}
}
