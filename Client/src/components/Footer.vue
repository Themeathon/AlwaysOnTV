<template>
	<v-footer
		app
		class="justify-space-between"
	>
		<div>
			{{ new Date().getFullYear() }} <v-icon
				icon="mdi-heart"
				color="red"
				size="small"
				class="mx-1"
			/> <strong>Always On TV</strong>
		</div>
		<div>
			<v-btn
				prepend-icon="mdi-github"
				variant="outlined"
				size="small"
				href="https://github.com/Themeathon/AlwaysOnTV/discussions"
				target="_blank"
				rel="noopener"
			>
				Help &amp; Discussions
			</v-btn>
			<v-btn
				prepend-icon="mdi-coffee"
				variant="outlined"
				size="small"
				href="https://ko-fi.com/alwaysontv"
				target="_blank"
				class="ml-5"
				color="yellow"
			>
				Support us on Ko-fi
			</v-btn>
		</div>
	</v-footer>
</template>
