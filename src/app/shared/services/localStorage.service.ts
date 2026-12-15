import { Injectable } from '@angular/core';
import { ActiveUser, RegisteredUser } from '../interfaces';

@Injectable({ providedIn: 'root' })
export class LocalStorageService {
	public getRegisteredUsers(): Array<RegisteredUser> | [] {
		const registeredUsers = localStorage.getItem('registeredUsers');
		if (registeredUsers) {
			return JSON.parse(registeredUsers);
		}

		return [];
	}

	public addNewUserToRegistered(newUser: RegisteredUser): void {
		const registeredUsers = localStorage.getItem('registeredUsers');
		if (registeredUsers) {
			const users: Array<RegisteredUser> = JSON.parse(registeredUsers);
			localStorage.setItem('registeredUsers', JSON.stringify([...users, newUser]));

			return;
		}
		localStorage.setItem('registeredUsers', JSON.stringify([newUser]));
	}

	public updateRegisteredUserByEmail(newUserInfo: RegisteredUser) {
		const updatedUserInfo: RegisteredUser = this.getFullUserInfoByEmail(newUserInfo.email);
		updatedUserInfo.powerUps = newUserInfo.powerUps;
		updatedUserInfo.selectedHero = newUserInfo.selectedHero;
		updatedUserInfo.favourites = newUserInfo.favourites;

		const filteredRegisteredUsers = this.getRegisteredUsers().filter(
			(registeredUser: RegisteredUser) => registeredUser.email !== newUserInfo.email
		);

		localStorage.setItem('registeredUsers', JSON.stringify([...filteredRegisteredUsers, updatedUserInfo]));
	}

	public getFullUserInfoByEmail(email: string): RegisteredUser {
		return this.getRegisteredUsers().filter(registeredUser => registeredUser.email === email)[0];
	}

	public getFullUserInfoById(userId: number): RegisteredUser {
		return this.getRegisteredUsers().filter(registeredUser => registeredUser.id === userId)[0];
	}

	public setUserSession(activeUser: ActiveUser): void {
		localStorage.setItem('session', JSON.stringify(activeUser));
	}

	public removeUserSession() {
		localStorage.setItem('session', '');
	}

	public getUserSession(): ActiveUser {
		const sessions = localStorage.getItem('session');
		if (sessions) {
			return JSON.parse(sessions);
		}

		return {} as ActiveUser;
	}

	/**
	 * Marks the user the API signed in as the active one and returns their stored data,
	 * creating an empty record on the first sign-in in this browser.
	 * Temporary: favourites, power-ups and battles move to the API in the next stage-3 step.
	 */
	public startSession(user: Pick<RegisteredUser, 'id' | 'email' | 'name'>): RegisteredUser {
		// Records from the old browser-only login carry plain-text passwords: drop them.
		const users = this.getRegisteredUsers().filter(registered => !('password' in registered));
		localStorage.setItem('registeredUsers', JSON.stringify(users));
		let stored = this.getFullUserInfoById(user.id);
		if (!stored) {
			stored = { id: user.id, email: user.email, name: user.name, favourites: [], selectedHero: '', powerUps: [] };
			this.addNewUserToRegistered(stored);
		}
		this.setUserSession({ userId: user.id });

		return stored;
	}
}
