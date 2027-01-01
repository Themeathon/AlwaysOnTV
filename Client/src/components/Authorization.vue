<template>
	<v-main
		v-if="state.isLinkInvalid"
		class="login"
	>
		<v-card
			width="100%"
			max-width="380"
		>
			<v-card-text>
				This player link is no longer valid. Copy a new one from Settings &gt; OBS Setup.
			</v-card-text>
		</v-card>
	</v-main>
	<v-main
		v-else-if="!checking"
		class="login"
	>
		<v-card
			width="100%"
			max-width="380"
		>
			<form @submit.prevent="updatePasswordAndAuth">
				<v-card-title>Always On TV</v-card-title>
				<v-card-subtitle>Enter the web password to continue.</v-card-subtitle>
				<v-card-text>
					<v-text-field
						ref="passwordField"
						v-model="password"
						:rules="[() => validPassword]"
						required
						autofocus
						type="password"
						autocomplete="current-password"
						label="Password"
					/>
					<v-btn
						type="submit"
						block
						size="large"
						color="primary"
						variant="flat"
						:disabled="!password"
						:loading="isLoading"
					>
						Log in
					</v-btn>
				</v-card-text>
			</form>
		</v-card>
	</v-main>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';

import { auth } from '@/ky';
import { getPassword, playerKey, savePassword, savePlayerKey } from '@/password';
import { ensureSocketConnected, state } from '@/socket';

const emit = defineEmits(['authenticate']);

const passwordField = ref(null);
const checking = ref(true);
const password = ref('');
const isLoading = ref(false);

const validPassword = ref(true);

watch(password, () => {
	validPassword.value = true;
});

const updatePasswordAndAuth = () => {
	savePassword(password.value);

	tryAuth();
};

const tryAuth = async () => {
	try {
		isLoading.value = true;
		const { authenticated } = await auth.post('').json();

		if (authenticated) {
			// Starts the cookie's lifetime over
			if (getPassword()) savePassword(getPassword());

			ensureSocketConnected();
			emit('authenticate');
		}
	} catch (error) {
		let message = 'A network error occurred. Check the backend console.';

		if (error.response) {
			message = await error.response.text();
		} else if (error.message) {
			message = error.message;
		}

		validPassword.value = message;

		await passwordField.value.validate();
	} finally {
		isLoading.value = false;
	}
};

// The socket checks the key. Only a valid one is saved, since the players in OBS share their cookies.
if (playerKey) {
	watch(() => state.connected, connected => {
		if (!connected) return;
		savePlayerKey();
		emit('authenticate');
	}, { immediate: true });
}

onMounted(async () => {
	if (playerKey) return;

	password.value = getPassword();

	try {
		const { authenticated } = await auth.post('').json();

		if (authenticated) {
			ensureSocketConnected();
			emit('authenticate');
			return;
		}
	} catch {
		// Fall through to the login form
	}

	checking.value = false;
});
</script>
