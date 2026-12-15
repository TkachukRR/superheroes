import { Component, ChangeDetectionStrategy } from '@angular/core';
import { ApiStatusComponent } from './shared/components/api-status/api-status.component';
import { HeaderComponent } from './components/header/header.component';
import { MainLayoutComponent } from './shared/components/main-layout/main-layout.component';
import { MessageWindowComponent } from './shared/components/message-window/message-window.component';

@Component({
	selector: 'app-root',
	imports: [ApiStatusComponent, HeaderComponent, MainLayoutComponent, MessageWindowComponent],
	templateUrl: './app.component.html',
	styleUrls: ['./app.component.scss'],
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppComponent {}
