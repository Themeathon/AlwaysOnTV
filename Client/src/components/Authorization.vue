<template>
	<v-container
		v-if="!checking"
		class="h-100 d-flex flex-column"
		align="center"
		justify-content="center"
	>
		<v-row
			align="center"
			justify="center"
		>
			<v-card
				width="100%"
				max-width="800"
			>
				<v-card-title class="text-h3 py-4">
					Authorization
				</v-card-title>

				<v-card-subtitle>
					Please authenticate with this app.
				</v-card-subtitle>

				<v-card-text>
					<v-text-field
						ref="passwordField"
						v-model="password"
						:rules="[
							() => validPassword
						]"
						required
						type="password"
						autocomplete="current-password"
						label="Password"
						variant="solo-filled"
					/>
				</v-card-text>

				<v-card-actions>
					<v-spacer />

					<v-btn
						:disabled="!password"
						:loading="isLoading"
						@click="updatePasswordAndAuth"
					>
						Authorize
					</v-btn>
				</v-card-actions>
			</v-card>
		</v-row>
	</v-container>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';

import { auth, isLoading } from '@/ky';
import { getPassword, savePassword } from '@/password';
import { ensureSocketConnected } from '@/socket';

const emit = defineEmits(['authenticate']);

const passwordField = ref(null);
const checking = ref(true);
const password = ref('');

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
	}
};

onMounted(async () => {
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
