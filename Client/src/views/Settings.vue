<template>
	<v-row
		justify="center"
		class="mt-2 flex-0-0"
	>
		<v-card
			class="settings-card mx-auto my-2"
		>
			<div class="search-bar">
				<v-card-title>
					Settings
				</v-card-title>
				<v-text-field
					v-model="search.query.value"
					:hint="searchStatus"
					persistent-hint
					clearable
					autocomplete="off"
					role="searchbox"
					label="Search settings"
					prepend-inner-icon="mdi-magnify"
					variant="solo-filled"
					density="compact"
					class="px-4 pb-2"
					@keydown.esc="search.query.value = ''"
				/>
				<div
					class="d-sr-only"
					role="status"
				>
					{{ searchStatus }}
				</div>
			</div>

			<div :class="mdAndUp ? 'd-flex' : ''">
				<v-tabs
					v-model="tab"
					:direction="mdAndUp ? 'vertical' : 'horizontal'"
					:show-arrows="!mdAndUp"
					color="primary"
				>
					<template
						v-for="section in sections"
						:key="section.value"
					>
						<div
							v-if="section.group && mdAndUp"
							aria-hidden="true"
							class="text-overline text-medium-emphasis px-4 pt-2"
						>
							{{ section.group }}
						</div>
						<v-tab
							:value="section.value"
							:prepend-icon="section.icon"
							:text="section.title"
							:class="tabClass(section.value)"
						>
							<template
								v-if="changedSections.has(section.value) || incompleteSections.has(section.value)"
								#append
							>
								<v-icon
									:color="incompleteSections.has(section.value) ? 'error' : 'warning'"
									:aria-label="incompleteSections.has(section.value) ? 'A value is missing' : 'Unsaved changes'"
									icon="mdi-circle"
									size="8"
								/>
							</template>
						</v-tab>
					</template>
				</v-tabs>

				<v-tabs-window
					v-model="tab"
					class="flex-grow-1"
				>
					<v-tabs-window-item
						eager
						value="playback"
						data-tab="playback"
					>
						<v-card-text>
							<SettingItem section="playback">
								<div class="text-subtitle-1 mb-1">
									When the queue is empty
								</div>
								<v-checkbox
									v-model="useRandomPlaylist"
									hide-details
									label="Uses a random video from the Random Playlist"
									@change="toggleCheckbox('useRandomPlaylist')"
								/>
								<v-checkbox
									v-model="useEntireRandomPlaylist"
									hide-details
									label="Uses an entire random playlist"
									@change="toggleCheckbox('useEntireRandomPlaylist')"
								/>
							</SettingItem>
							<v-divider class="my-4" />
							<SettingItem section="playback">
								<v-select
									v-model="selectedVideoQuality"
									:items="videoQualityOptions"
									item-title="name"
									item-value="quality"
									persistent-hint
									hint="Will be applied to the next video"
									label="Max. Video Quality"
									class="mb-2"
								/>
							</SettingItem>
							<SettingItem section="playback">
								<v-select
									v-model="youtubePlaybackMode"
									:items="playbackModeOptions"
									item-title="name"
									item-value="mode"
									persistent-hint
									hint="Streaming starts instantly; downloading fetches videos to disk before they play"
									label="YouTube Playback"
									class="mb-2"
								/>
							</SettingItem>
							<SettingItem section="playback">
								<v-select
									v-model="prefetchQueueAmount"
									:items="prefetchOptions"
									persistent-hint
									:hint="youtubePlaybackMode === 'download' ? 'How many upcoming videos to pre-download in advance' : 'How many upcoming videos to prepare streams for in advance'"
									label="Queue Caching Look-Ahead Amount"
								/>
							</SettingItem>

							<SettingItem section="playback">
								<v-switch
									v-model="localMediaFallback"
									:disabled="!settingsData.local_video_count"
									color="primary"
									hide-details
									class="mt-2"
									label="Play local videos while YouTube playback is broken"
								/>
								<div class="text-caption text-medium-emphasis">
									<template v-if="settingsData.local_video_count">
										Plays random videos from your {{ settingsData.local_video_count }} local videos until you fix the problem or skip to the next video.
									</template>
									<template v-else>
										Add videos under Local Media first.
									</template>
								</div>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="youtube-access"
						data-tab="youtube-access"
					>
						<v-card-text>
							<SettingItem section="youtube-access">
								<div class="text-subtitle-1 mb-2">
									YouTube cookies
								</div>
								<v-alert
									v-if="cookieAlert"
									:color="cookieAlert.color"
									:icon="cookieAlert.icon"
									variant="tonal"
									density="compact"
								>
									{{ cookieAlert.text }}
									<div class="d-flex flex-wrap ga-2 mt-2">
										<v-btn
											variant="outlined"
											size="small"
											prepend-icon="mdi-cookie-edit"
											@click="openCookiesDialog"
										>
											{{ cookieStatus.state === 'missing' ? 'Add cookies' : 'Manage cookies' }}
										</v-btn>
										<v-btn
											v-if="cookieStatus.file_exists"
											:loading="isDeletingCookies"
											variant="text"
											size="small"
											color="error"
											prepend-icon="mdi-delete"
											@click="deleteCookies"
										>
											Delete cookies.txt
										</v-btn>
									</div>
								</v-alert>
							</SettingItem>

							<v-divider class="my-4" />
							<SettingItem
								section="youtube-access"
								keywords="version"
							>
								<div class="text-subtitle-1 mb-1">
									yt-dlp
								</div>
								<div class="text-body-2 mb-2">
									<template v-if="ytdlp?.version">
										Version {{ ytdlp.version }}, {{ ytdlp.source === 'system' ? 'installed by your system' : 'installed by AOTV' }}
									</template>
									<span
										v-else-if="ytdlp"
										class="text-error"
									>
										yt-dlp was not found.{{ ytdlp.supported ? '' : ' Install it with your package manager.' }}
									</span>
								</div>
								<div class="text-caption text-medium-emphasis mb-2">
									<template v-if="ytdlp?.source === 'system'">
										Keep it current with your package manager, since YouTube changes often break older versions.
									</template>
									<template v-else>
										Updates together with AlwaysOnTV under Updates.
									</template>
								</div>
								<v-btn
									v-if="ytdlp?.source === 'missing' && ytdlp.supported"
									:loading="isUpdatingYtDlp"
									variant="outlined"
									size="small"
									prepend-icon="mdi-download"
									@click="updateYtDlp"
								>
									Install yt-dlp
								</v-btn>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="local-media"
						data-tab="local-media"
					>
						<v-card-subtitle class="pt-4">
							Paths the server will scan for local video files.
						</v-card-subtitle>
						<v-card-text>
							<SettingItem
								section="local-media"
								keywords="local media videos files folder"
							>
								<v-row
									v-for="(path, index) in localBasePaths"
									:key="index"
									density="compact"
									align="center"
								>
									<v-col cols="10">
										<v-text-field
											v-model="localBasePaths[index]"
											:label="`Path ${index + 1}`"
											variant="solo-filled"
											density="compact"
											hide-details="auto"
											placeholder="/path/to/your/videos"
										/>
									</v-col>
									<v-col cols="2">
										<v-btn
											icon="mdi-delete"
											variant="text"
											color="red"
											size="small"
											title="Remove Path"
											@click="removePath(index)"
										/>
									</v-col>
								</v-row>
								<v-row density="compact">
									<v-col class="d-flex justify-center">
										<v-btn
											icon="mdi-plus"
											variant="outlined"
											color="green"
											size="small"
											title="Add New Path"
											@click="addPath"
										/>
									</v-col>
								</v-row>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="twitch"
						data-tab="twitch"
					>
						<v-card-subtitle class="pt-4">
							Channel: {{ channelNameAndLogin }}
						</v-card-subtitle>
						<v-card-text class="pt-0">
							<SettingItem
								section="twitch"
								keywords="twitch"
							>
								<v-checkbox
									v-model="twitchEnabled"
									hide-details
									label="Enabled"
								/>
							</SettingItem>
							<SettingItem section="twitch">
								<v-text-field
									v-model="streamingTitle"
									:disabled="!twitchEnabled"
									color="dark"
									label="Streaming Title"
									variant="solo-filled"
									hide-details
									hint="If you want to use the video title in your streaming title use this: {{videoTitle}}"
								/>
							</SettingItem>
							<SettingItem section="twitch">
								<v-text-field
									v-model="clientID"
									:disabled="!twitchEnabled"
									class="my-2"
									:append-icon="showClientID ? 'mdi-eye' : 'mdi-eye-off'"
									:type="showClientID ? 'text' : 'password'"
									label="Client ID"
									variant="solo-filled"
									hide-details
									@click:append="showClientID = !showClientID"
								/>
							</SettingItem>
							<SettingItem section="twitch">
								<v-text-field
									v-model="clientSecret"
									:disabled="!twitchEnabled"
									class="my-2"
									:append-icon="showClientSecret ? 'mdi-eye' : 'mdi-eye-off'"
									:type="showClientSecret ? 'text' : 'password'"
									label="Client Secret"
									variant="solo-filled"
									hide-details
									@click:append="showClientSecret = !showClientSecret"
								/>
							</SettingItem>
							<SettingItem section="twitch">
								<v-btn
									color="purple"
									variant="outlined"
									prepend-icon="mdi-twitch"
									:loading="isAuthenticating === 'twitch'"
									:disabled="!canAuthenticate || !twitchEnabled"
									class="my-2"
									@click="openAuth('twitch')"
								>
									Connect With Twitch
								</v-btn>
								<v-expansion-panels class="my-2">
									<v-expansion-panel title="How to set up Twitch">
										<v-expansion-panel-text>
											<ol class="ml-4 text-body-2">
												<li class="mb-2">
													Open the <a
														href="https://dev.twitch.tv/console/apps"
														target="_blank"
														rel="noopener"
													>Twitch Developer Console</a> and register a new application.
												</li>
												<li class="mb-2">
													Set its OAuth Redirect URL to <code>{{ twitchCallbackURL }}</code>.
												</li>
												<li>
													Enter the Client ID and Client Secret, save, then click <strong>Connect With Twitch</strong>.
												</li>
											</ol>
										</v-expansion-panel-text>
									</v-expansion-panel>
								</v-expansion-panels>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="youtube"
						data-tab="youtube"
					>
						<v-card-subtitle class="pt-4">
							Channel: {{ settingsData.youtube?.connected ? (settingsData.youtube.channel?.title ?? 'Connected') : 'Not connected' }}
						</v-card-subtitle>
						<v-card-text class="pt-0">
							<SettingItem
								section="youtube"
								keywords="youtube"
							>
								<v-checkbox
									v-model="youtubeEnabled"
									hide-details
									label="Enabled"
								/>
							</SettingItem>
							<SettingItem section="youtube">
								<v-text-field
									v-model="youtubeTitle"
									:disabled="!youtubeEnabled"
									maxlength="100"
									color="dark"
									label="Streaming Title"
									variant="solo-filled"
									hide-details
									hint="If you want to use the video title in your streaming title use this: {{videoTitle}}"
								/>
								<v-alert
									v-if="settingsData.youtube?.last_error"
									color="error"
									variant="tonal"
									density="compact"
									class="my-2"
								>
									Last title update failed: {{ settingsData.youtube.last_error }}
								</v-alert>
								<div class="text-caption text-medium-emphasis my-2">
									YouTube titles can be up to 100 characters long, and YouTube allows about 190 title changes per day.
								</div>
							</SettingItem>
							<SettingItem section="youtube">
								<v-text-field
									v-model="youtubeClientID"
									:disabled="!youtubeEnabled"
									class="my-2"
									:append-icon="showYouTubeClientID ? 'mdi-eye' : 'mdi-eye-off'"
									:type="showYouTubeClientID ? 'text' : 'password'"
									label="Client ID"
									variant="solo-filled"
									hide-details
									@click:append="showYouTubeClientID = !showYouTubeClientID"
								/>
							</SettingItem>
							<SettingItem section="youtube">
								<v-text-field
									v-model="youtubeClientSecret"
									:disabled="!youtubeEnabled"
									class="my-2"
									:append-icon="showYouTubeClientSecret ? 'mdi-eye' : 'mdi-eye-off'"
									:type="showYouTubeClientSecret ? 'text' : 'password'"
									label="Client Secret"
									variant="solo-filled"
									hide-details
									@click:append="showYouTubeClientSecret = !showYouTubeClientSecret"
								/>
							</SettingItem>
							<SettingItem section="youtube">
								<v-btn
									color="red"
									variant="outlined"
									prepend-icon="mdi-youtube"
									:loading="isAuthenticating === 'youtube'"
									:disabled="!youtubeCredentialsSaved || !youtubeEnabled"
									class="my-2"
									@click="openAuth('youtube')"
								>
									Connect With YouTube
								</v-btn>
								<v-expansion-panels class="my-2">
									<v-expansion-panel title="How to set up YouTube">
										<v-expansion-panel-text>
											<ol class="ml-4 text-body-2">
												<li class="mb-2">
													<a
														href="https://console.cloud.google.com/projectcreate"
														target="_blank"
														rel="noopener"
													>Create a Google Cloud project</a>.
												</li>
												<li class="mb-2">
													<a
														href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
														target="_blank"
														rel="noopener"
													>Enable the YouTube Data API v3</a> for it.
												</li>
												<li class="mb-2">
													Set up the <a
														href="https://console.cloud.google.com/auth/overview"
														target="_blank"
														rel="noopener"
													>OAuth consent screen</a> with the user type <strong>External</strong>, then set its publishing status to
													<strong>In production</strong>. In "Testing", Google ends the login after 7 days.
												</li>
												<li class="mb-2">
													<a
														href="https://console.cloud.google.com/apis/credentials"
														target="_blank"
														rel="noopener"
													>Create an OAuth client ID</a> of type <strong>Web application</strong> with this redirect URI:
													<code>{{ youtubeCallbackURL }}</code>
												</li>
												<li>
													Enter the Client ID and Client Secret, save, then click <strong>Connect With YouTube</strong>.
													Google warns that the app is unverified; that is expected for your own app.
												</li>
											</ol>
											<p class="text-caption mt-2">
												Google only accepts <code>localhost</code> or https redirect URIs, so connect from the machine AlwaysOnTV runs on.
											</p>
										</v-expansion-panel-text>
									</v-expansion-panel>
								</v-expansion-panels>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="obs"
						data-tab="obs"
					>
						<v-card-subtitle class="pt-4">
							Add this URL as a Browser source in OBS or other streaming software.
						</v-card-subtitle>
						<v-card-text>
							<SettingItem section="obs">
								<v-text-field
									:model-value="obsURL"
									readonly
									label="Player URL"
									variant="solo-filled"
									hint="If OBS runs on another machine, replace localhost with this machine's IP address"
									persistent-hint
									append-inner-icon="mdi-content-copy"
									@click:append-inner="copyOBSURL"
								/>
							</SettingItem>
							<SettingItem section="obs">
								<div class="text-subtitle-1 mt-6 mb-2">
									Quick setup
								</div>
								<ol class="ml-5 text-body-2">
									<li class="mb-3">
										Copy the Player URL above.
									</li>
									<li class="mb-3">
										In OBS, add a <strong>Browser</strong> source. Paste the URL, set the size to {{ obsSize }} (your Max. Video Quality)
										and tick <strong>Control audio via OBS</strong>.
									</li>
									<li
										v-if="settingsData.password_enabled"
										class="mb-3"
									>
										Select the source, click <strong>Interact</strong> and enter your web password. OBS remembers it for a year.
										<div>
											<v-btn
												variant="text"
												size="small"
												prepend-icon="mdi-lock-open"
												class="px-1 step-btn"
												@click="tab = 'security'"
											>
												Turn off the password
											</v-btn>
										</div>
									</li>
									<li>
										In <strong>Interact</strong>, click the player and press <kbd>k</kbd> to hide the navigation bar and controls.
										OBS remembers this too.
										<div>
											<v-btn
												variant="text"
												size="small"
												prepend-icon="mdi-play"
												:href="obsURL"
												target="_blank"
												class="px-1 step-btn"
											>
												Try it in your browser
											</v-btn>
										</div>
									</li>
								</ol>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="automation"
						data-tab="automation"
					>
						<v-card-text>
							<SettingItem
								section="automation"
								keywords="page permissions full access connected"
							>
								<div class="text-subtitle-1 mb-2">
									Let AlwaysOnTV control OBS
								</div>
								<v-alert
									:color="obsAlert.color"
									:icon="obsAlert.icon"
									variant="tonal"
									density="compact"
									class="mb-4"
								>
									{{ obsAlert.text }}
								</v-alert>
							</SettingItem>

							<SettingItem
								section="automation"
								:keywords="obs.restart_enabled ? '' : 'hours minutes seconds stay offline wait until the current video has ended'"
							>
								<v-switch
									v-model="obs.restart_enabled"
									color="primary"
									hide-details
									label="Restart the stream on a schedule"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									Stops the stream, waits until it is completely off and starts it again, every time it has been live for this long.
								</div>
							</SettingItem>
							<template v-if="obs.restart_enabled">
								<SettingItem
									section="automation"
									keywords="youtube twitch recommended limit"
								>
									<div class="d-flex align-center text-subtitle-2 mb-1">
										Restart after
										<v-tooltip
											v-for="tip in restartTips"
											:key="tip.service"
											:model-value="openTip === tip.service"
											:text="tip.text"
											location="top"
											max-width="320"
											@update:model-value="isOpen => toggleTip(tip.service, isOpen)"
										>
											<template #activator="{ props }">
												<v-btn
													v-bind="props"
													:icon="tip.icon"
													:color="tip.color"
													:aria-label="`Recommended time for ${tip.service}`"
													variant="text"
													size="small"
													@click="toggleTip(tip.service, true)"
												/>
											</template>
										</v-tooltip>
									</div>
									<div class="d-flex flex-wrap ga-2">
										<v-number-input
											v-model="obsRestartHours"
											:min="0"
											:max="167"
											:error="!obs.restart_minutes"
											label="Hours"
											min-width="140"
										/>
										<v-number-input
											v-model="obsRestartMinutes"
											:min="0"
											:max="59"
											:error="!obs.restart_minutes"
											label="Minutes"
											min-width="140"
										/>
									</div>
								</SettingItem>
								<SettingItem section="automation">
									<div class="text-subtitle-2 mb-1">
										Stay offline before starting again
									</div>
									<v-number-input
										v-model="obs.restart_pause_seconds"
										:min="10"
										:max="600"
										label="Seconds"
										hint="How long the stream stays off, from 10 to 600 seconds"
										persistent-hint
									/>
								</SettingItem>
								<SettingItem section="automation">
									<v-switch
										v-model="obs.restart_wait_enabled"
										color="primary"
										persistent-hint
										hint="The next video starts from the beginning when the stream is back"
										label="Wait until the current video has ended"
										class="ml-4 mt-2"
									/>
									<v-number-input
										v-if="obs.restart_wait_enabled"
										v-model="obs.restart_max_wait_minutes"
										:min="1"
										:max="1440"
										label="Wait at most (minutes)"
										hint="Then the stream restarts in the middle of the video. It can be live for this much longer, so choose a shorter time above to stay under the limits of YouTube and Twitch."
										persistent-hint
										class="ml-4 mt-2"
									/>
								</SettingItem>
							</template>

							<SettingItem section="automation">
								<v-switch
									v-model="obs.auto_start_enabled"
									color="primary"
									hide-details
									label="Start the stream again when it ends unexpectedly"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									For example when Twitch ends it after 48 hours, or when the connection breaks for longer than OBS tries to reconnect.
									Tries for 10 minutes. A stream that you stop yourself stays off.
								</div>
							</SettingItem>

							<SettingItem
								section="automation"
								:keywords="obs.fallback_enabled ? '' : 'fallback scene name switch back automatically when videos play again'"
							>
								<v-switch
									v-model="obs.fallback_enabled"
									color="primary"
									hide-details
									label="Switch the scene when videos stop playing"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									OBS switches to another scene when no video has played for 5 minutes. After you fix the problem, click Resolved
									in the banner at the top of AlwaysOnTV to switch back.
								</div>
							</SettingItem>
							<SettingItem
								section="automation"
								keywords="fallback"
							>
								<v-combobox
									v-if="obs.fallback_enabled"
									:model-value="obs.fallback_scene"
									:items="state.obs?.player?.scenes ?? []"
									:error="!obs.fallback_scene"
									:hint="obsSceneHint"
									persistent-hint
									clearable
									label="Scene name"
									@update:model-value="value => obs.fallback_scene = (value ?? '').trim()"
								/>
							</SettingItem>
							<SettingItem section="automation">
								<v-switch
									v-if="obs.fallback_enabled"
									v-model="obs.auto_resolve_enabled"
									color="primary"
									persistent-hint
									hint="Returns to the previous scene without a click, once videos have played for 30 seconds"
									label="Switch back automatically when videos play again"
									class="ml-4 mt-2"
								/>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="notifications"
						data-tab="notifications"
					>
						<v-card-text>
							<SettingItem
								section="notifications"
								:keywords="notifications.discord_enabled ? '' : `url test ping mention user role id ${notificationTypes.map(type => `${type.title} ${type.text}`).join(' ')}`"
							>
								<v-switch
									v-model="notifications.discord_enabled"
									color="primary"
									hide-details
									label="Send messages to Discord"
								/>
								<div class="text-caption text-medium-emphasis mb-2">
									In Discord, open the settings of a channel, then Integrations &gt; Webhooks. Create a webhook and copy its URL.
								</div>
							</SettingItem>
							<template v-if="notifications.discord_enabled">
								<SettingItem section="notifications">
									<v-text-field
										v-model.trim="notifications.discord_webhook_url"
										:append-icon="showWebhook ? 'mdi-eye' : 'mdi-eye-off'"
										:type="showWebhook ? 'text' : 'password'"
										:error="!isWebhookValid"
										hint="Keep it secret: everyone with this URL can post to your channel"
										persistent-hint
										autocomplete="off"
										placeholder="https://discord.com/api/webhooks/..."
										label="Webhook URL"
										variant="solo-filled"
										@click:append="showWebhook = !showWebhook"
									/>
								</SettingItem>
								<SettingItem
									section="notifications"
									keywords="mention user role id"
								>
									<v-switch
										v-model="notifications.ping_enabled"
										color="primary"
										persistent-hint
										hint="Choose below which messages ping. Good news, like a stream that is live again, never does."
										label="Ping me or a role"
									/>
								</SettingItem>
								<SettingItem
									section="notifications"
									keywords="ping mention"
								>
									<div
										v-if="notifications.ping_enabled"
										class="d-flex flex-wrap ga-2 mt-2"
									>
										<v-select
											v-model="notifications.ping_type"
											:items="[{ title: 'A user', value: 'user' }, { title: 'A role', value: 'role' }]"
											label="Who to ping"
											min-width="140"
											max-width="180"
										/>
										<v-text-field
											v-model.trim="notifications.ping_id"
											:error="!isPingValid"
											:label="notifications.ping_type === 'role' ? 'Role ID' : 'User ID'"
											:hint="notifications.ping_type === 'role'
												? 'Turn on Developer Mode in Discord under Settings > Advanced. Then right-click the role in the server settings and copy its ID.'
												: 'Turn on Developer Mode in Discord under Settings > Advanced. Then right-click your name and copy your user ID.'"
											persistent-hint
											autocomplete="off"
											inputmode="numeric"
											min-width="240"
										/>
									</div>
								</SettingItem>
								<SettingItem section="notifications">
									<v-btn
										:disabled="!isWebhookValid || (notifications.ping_enabled && !isPingValid)"
										:loading="isTestingWebhook"
										variant="outlined"
										size="small"
										prepend-icon="mdi-send"
										class="my-3"
										@click="testWebhook"
									>
										Send test message
									</v-btn>
								</SettingItem>

								<div class="text-subtitle-2 mt-2">
									Send a message when
								</div>
								<SettingItem
									v-for="type in notificationTypes"
									:key="type.key"
									section="notifications"
								>
									<v-switch
										v-model="notifications[type.key]"
										:label="type.title"
										:hint="type.text"
										persistent-hint
										color="primary"
									/>
									<v-checkbox
										v-if="notifications.ping_enabled && notifications[type.key]"
										v-model="notifications[`ping_${type.key}`]"
										:aria-label="`Ping: ${type.title}`"
										label="Ping"
										density="compact"
										hide-details
										class="ml-4"
									/>
								</SettingItem>
							</template>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="security"
						data-tab="security"
					>
						<v-card-text>
							<SettingItem section="security">
								<v-switch
									v-model="passwordEnabled"
									color="primary"
									hide-details
									label="Require a password to open the web interface"
								/>
							</SettingItem>
							<SettingItem section="security">
								<v-text-field
									v-model="newPassword"
									:disabled="!passwordEnabled"
									:append-icon="showNewPassword ? 'mdi-eye' : 'mdi-eye-off'"
									:type="showNewPassword ? 'text' : 'password'"
									:hint="passwordRequired ? 'Set a password to turn protection on' : 'Leave empty to keep the current password'"
									:error="passwordRequired"
									persistent-hint
									autocomplete="new-password"
									label="New Password"
									variant="solo-filled"
									class="my-2"
									@click:append="showNewPassword = !showNewPassword"
								/>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>

					<v-tabs-window-item
						eager
						value="updates"
						data-tab="updates"
					>
						<v-card-subtitle class="pt-4">
							Installed version: v{{ settingsData.version }}
						</v-card-subtitle>
						<v-card-text>
							<SettingItem section="updates">
								<v-switch
									v-model="updateCheckEnabled"
									color="primary"
									hide-details
									label="Notify me when a new AlwaysOnTV version is released"
								/>
							</SettingItem>

							<v-divider class="my-4" />
							<SettingItem section="updates">
								<div class="text-subtitle-1 mb-1">
									Update packages
								</div>
								<div class="text-caption text-medium-emphasis mb-2">
									Updates the server and web interface packages{{ ytdlp?.source === 'managed' ? ' and yt-dlp' : '' }}, then restarts AlwaysOnTV.
									Try this first when YouTube playback stops working. New AlwaysOnTV versions still come through the release banner.
								</div>
								<v-btn
									:loading="selfUpdate.isUpdating.value"
									variant="outlined"
									size="small"
									prepend-icon="mdi-update"
									@click="selfUpdate.startSelfUpdate"
								>
									{{ ytdlp?.source === 'managed' ? 'Update packages & yt-dlp' : 'Update packages' }}
								</v-btn>
								<div
									v-if="selfUpdate.isUpdating.value && selfUpdate.status.value?.step"
									class="text-caption mt-2"
								>
									{{ selfUpdate.status.value.step }}...
								</div>
								<div
									v-for="note in selfUpdate.status.value?.notes ?? []"
									:key="note"
									class="text-caption mt-2"
								>
									{{ note }}
								</div>
								<div
									v-if="selfUpdate.error.value"
									class="text-caption text-error mt-2"
								>
									Update failed, nothing was changed: {{ selfUpdate.error.value }}
								</div>
							</SettingItem>
						</v-card-text>
					</v-tabs-window-item>
				</v-tabs-window>
			</div>

			<v-card-actions class="save-bar">
				<v-btn
					variant="text"
					prepend-icon="mdi-book-open-variant"
					:href="guide.href"
					:aria-label="`Open guide: ${guide.title}`"
					target="_blank"
					rel="noopener"
				>
					<span class="hide-on-phone">Open&nbsp;</span>Guide
				</v-btn>
				<v-spacer />
				<span
					v-if="incompleteSections.size"
					class="text-caption text-error mr-2"
				>
					A value is missing under {{ sections.filter(section => incompleteSections.has(section.value)).map(section => section.title).join(', ') }}
				</span>
				<span
					v-else-if="canSave"
					class="text-caption text-warning mr-2"
				>
					Unsaved changes
				</span>
				<v-btn
					class="px-4"
					color="green"
					variant="outlined"
					prepend-icon="mdi-content-save"
					:disabled="!canSave"
					:loading="isLoading"
					@click="saveSettings"
				>
					Save
				</v-btn>
				<v-spacer />
			</v-card-actions>
		</v-card>
	</v-row>

	<v-dialog
		v-model="cookiesDialog"
		max-width="720"
	>
		<v-card title="YouTube cookies">
			<v-card-text>
				<ol class="ml-4">
					<li class="mb-2">
						Install a browser extension that exports cookies in Netscape format, for example "Get cookies.txt LOCALLY".
					</li>
					<li class="mb-2">
						Log into YouTube in that browser. A secondary account is safest.
					</li>
					<li class="mb-2">
						Open youtube.com and export the cookies with the extension.
					</li>
					<li>
						Choose the exported file below, or paste its contents. It replaces <code>cookies.txt</code> in the <code>data</code> folder.
					</li>
				</ol>

				<v-expansion-panels
					v-if="cookieStatus?.count"
					class="mt-4"
				>
					<v-expansion-panel :title="`Current cookies (${cookieStatus.count}), values hidden`">
						<v-expansion-panel-text>
							<v-table density="compact">
								<thead>
									<tr>
										<th>Name</th>
										<th>Value</th>
										<th>Expires</th>
									</tr>
								</thead>
								<tbody>
									<tr
										v-for="cookie in cookieStatus.cookies"
										:key="`${cookie.domain}/${cookie.name}`"
									>
										<td>{{ cookie.name }}</td>
										<td class="text-medium-emphasis">
											••••••••
										</td>
										<td :class="cookie.expired ? 'text-error' : ''">
											{{ cookie.expires ? formatDate(cookie.expires) : 'Session' }}{{ cookie.expired ? ' (expired)' : '' }}
										</td>
									</tr>
								</tbody>
							</v-table>
						</v-expansion-panel-text>
					</v-expansion-panel>
				</v-expansion-panels>

				<v-file-input
					accept=".txt"
					label="Exported cookies.txt"
					prepend-icon="mdi-file-upload"
					variant="solo-filled"
					density="compact"
					hide-details
					class="mt-4"
					@update:model-value="readCookieFile"
				/>
				<v-textarea
					v-model="cookieText"
					:error-messages="cookieError"
					label="Or paste the contents here"
					placeholder="# Netscape HTTP Cookie File"
					variant="solo-filled"
					rows="5"
					class="mt-2 cookie-input"
					autocomplete="off"
					spellcheck="false"
				/>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="cookiesDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					:disabled="!cookieText.trim()"
					:loading="isSavingCookies"
					color="green"
					variant="outlined"
					prepend-icon="mdi-content-save"
					@click="saveCookies"
				>
					Save cookies
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-snackbar
		v-model="snackbar"
		timeout="3000"
	>
		{{ snackbarText }}
		<template #actions>
			<v-btn
				color="blue"
				variant="text"
				@click="snackbar = false"
			>
				Close
			</v-btn>
		</template>
	</v-snackbar>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useDisplay } from 'vuetify';

import SettingItem from '@/components/SettingItem.vue';
import emitter from '@/event-bus';
import ky, { API_URL, isLoading } from '@/ky';
import { savePassword } from '@/password';
import { useSelfUpdate } from '@/selfUpdate';
import { useSettingsSearch } from '@/settingsSearch';
import { state } from '@/socket';

const selfUpdate = useSelfUpdate();

const { mdAndUp } = useDisplay();

const sections = [
	{ value: 'playback', title: 'Playback', icon: 'mdi-play-circle', guide: 'getting-started/playback.html', group: 'Videos' },
	{ value: 'youtube-access', title: 'YouTube Access', icon: 'mdi-cookie', guide: 'advanced/cookies.html' },
	{ value: 'local-media', title: 'Local Media', icon: 'mdi-folder', guide: 'getting-started/adding-videos.html#your-own-video-files' },
	{ value: 'obs', title: 'OBS Setup', icon: 'mdi-broadcast', guide: 'obs/player.html', group: 'Streaming' },
	{ value: 'automation', title: 'Stream Automation', icon: 'mdi-robot', guide: 'obs/automation.html' },
	{ value: 'twitch', title: 'Twitch', icon: 'mdi-twitch', guide: 'integrations/twitch.html' },
	{ value: 'youtube', title: 'YouTube Livestream', icon: 'mdi-youtube', guide: 'integrations/youtube.html' },
	{ value: 'notifications', title: 'Notifications', icon: 'mdi-bell', guide: 'integrations/discord.html', group: 'System' },
	{ value: 'security', title: 'Web Password', icon: 'mdi-lock', guide: 'getting-started/first-start.html#change-the-password' },
	{ value: 'updates', title: 'Updates', icon: 'mdi-update', guide: 'getting-started/updating.html' },
];
const route = useRoute();
const tab = ref(sections.some(section => section.value === route.query.tab) ? route.query.tab : 'playback');

const guide = computed(() => {
	const section = sections.find(({ value }) => value === tab.value);
	return { title: section.title, href: `https://themeathon.github.io/AlwaysOnTV/${section.guide}` };
});

const search = useSettingsSearch(Object.fromEntries(sections.map(section => [section.value, section.title])));
const matchedTabs = search.matchedSections;
const tabClass = value => ({
	'tab--match': matchedTabs.value.has(value),
	'tab--dimmed': matchedTabs.value.size > 0 && !matchedTabs.value.has(value),
});

const searchStatus = computed(() => {
	if (!search.words.value.length) return '';
	if (!matchedTabs.value.size) return 'No setting found';
	const count = search.matchCount.value;
	const titles = sections.filter(section => matchedTabs.value.has(section.value)).map(section => section.title);
	return `${count} matching ${count === 1 ? 'setting' : 'settings'} in ${titles.join(', ')}`;
});

// Otherwise a tab opened from further down starts in the middle
watch(tab, () => { document.querySelector('.v-main__scroller')?.scrollTo({ top: 0, behavior: 'instant' }); });

// Only while typing, so the other tabs can still be opened during a search
const TAB_ANIMATION = 350;
watch(search.words, async words => {
	// The settings report their matches first
	await nextTick();
	const matched = matchedTabs.value;
	if (!matched.size) return;

	if (!matched.has(tab.value)) {
		tab.value = sections.find(section => matched.has(section.value)).value;
		// Until then the page is as long as the old tab
		await new Promise(resolve => { setTimeout(resolve, TAB_ANIMATION); });
		if (words !== search.words.value) return;
	}
	document.querySelector(`[data-tab="${tab.value}"] .setting-item--match`)?.scrollIntoView({ block: 'nearest' });
});

const obsURL = new URL('video', `${window.location.origin  }/`).href;

const copyOBSURL = async () => {
	try {
		// navigator.clipboard is undefined on plain http from a non-localhost host
		await navigator.clipboard.writeText(obsURL);
		showSnackbar('Player URL copied.');
	} catch {
		showSnackbar('Could not copy. Select the URL and copy it manually.');
	}
};

const settingsData = ref({});
const isLoaded = ref(false);
// The sections of { section: condition } whose condition is true. Before the settings are loaded, nothing can be wrong yet.
const toSet = conditions => new Set(isLoaded.value ? Object.keys(conditions).filter(section => conditions[section]) : []);
const passwordEnabled = ref(true);
const newPassword = ref('');
const updateCheckEnabled = ref(true);
const showNewPassword = ref(false);

const passwordRequired = computed(() =>
	passwordEnabled.value && !settingsData.value?.password_enabled && !newPassword.value,
);
const showClientID = ref(false);
const showClientSecret = ref(false);
// Name of the service whose login window is open, or false
const isAuthenticating = ref(false);
const useRandomPlaylist = ref(false);
const useEntireRandomPlaylist = ref(false);
const selectedVideoQuality = ref(null);
const prefetchQueueAmount = ref(1);
const youtubePlaybackMode = ref('stream');
const localMediaFallback = ref(false);
const cookiesDialog = ref(false);
const cookieStatus = ref(null);
const cookieText = ref('');
const cookieError = ref('');
const isSavingCookies = ref(false);
const isDeletingCookies = ref(false);
const ytdlp = ref(null);
const isUpdatingYtDlp = ref(false);

const formatDate = seconds => new Date(seconds * 1000).toLocaleDateString();

const cookieAlert = computed(() => {
	const status = cookieStatus.value;
	if (!status) return null;

	if (status.state === 'missing') {
		return {
			color: 'error', icon: 'mdi-cookie-off',
			text: 'No YouTube cookies. Without them YouTube\'s bot detection ("Sign in to confirm you\'re not a bot") can stop videos from playing, in both playback modes.',
		};
	}
	if (status.rejected) {
		return {
			color: 'error', icon: 'mdi-cookie-alert',
			text: 'YouTube rejected these cookies at its last bot check. Export fresh ones.',
		};
	}
	if (status.state === 'expired') {
		return {
			color: 'warning', icon: 'mdi-cookie-alert',
			text: `Your YouTube login cookies expired${status.expires_at ? ` on ${formatDate(status.expires_at)}` : ''}. Export fresh ones.`,
		};
	}
	if (status.state === 'logged_out') {
		return {
			color: 'warning', icon: 'mdi-cookie-alert',
			text: 'cookies.txt has YouTube cookies but no login cookies. Log into YouTube before you export them.',
		};
	}
	return {
		color: 'success', icon: 'mdi-cookie-check',
		text: `${status.count} YouTube cookies${status.expires_at ? `, login valid until ${formatDate(status.expires_at)}` : ''}.`,
	};
});

const fetchCookies = async () => {
	try {
		cookieStatus.value = await ky.get('youtube/cookies').json();
	} catch (error) {
		showSnackbar(`Error loading cookies: ${error.message}`);
	}
};

const fetchYtDlp = async () => {
	try {
		ytdlp.value = await ky.get('youtube/yt-dlp').json();
	} catch (error) {
		showSnackbar(`Error loading yt-dlp info: ${error.message}`);
	}
};

const openCookiesDialog = () => {
	cookieText.value = '';
	cookieError.value = '';
	cookiesDialog.value = true;
};

const readCookieFile = async file => {
	const selected = Array.isArray(file) ? file[0] : file;
	if (selected) cookieText.value = await selected.text();
};

const saveCookies = async () => {
	try {
		isSavingCookies.value = true;
		cookieError.value = '';
		await ky.put('youtube/cookies', { json: { content: cookieText.value } }).json();
		cookieText.value = '';
		cookiesDialog.value = false;
		await fetchCookies();
		emitter.$emit('playback_health_changed');
		showSnackbar('Cookies saved.');
	} catch (error) {
		cookieError.value = error.message;
	} finally {
		isSavingCookies.value = false;
	}
};

const deleteCookies = async () => {
	if (!window.confirm('Delete cookies.txt? You need to export the cookies again to restore it.')) return;

	try {
		isDeletingCookies.value = true;
		await ky.delete('youtube/cookies').json();
		await fetchCookies();
		emitter.$emit('playback_health_changed');
		showSnackbar('cookies.txt deleted.');
	} catch (error) {
		showSnackbar(`Error deleting cookies: ${error.message}`);
	} finally {
		isDeletingCookies.value = false;
	}
};

const updateYtDlp = async () => {
	try {
		isUpdatingYtDlp.value = true;
		ytdlp.value = await ky.post('youtube/yt-dlp/update', { timeout: 6 * 60 * 1000 }).json();
		emitter.$emit('playback_health_changed');
		showSnackbar(`yt-dlp ${ytdlp.value.version} is ready.`);
	} catch (error) {
		showSnackbar(`yt-dlp update failed: ${error.message}`);
	} finally {
		isUpdatingYtDlp.value = false;
	}
};
const twitchEnabled = ref(false);
const youtubeEnabled = ref(false);
const youtubeTitle = ref('');
const youtubeClientID = ref('');
const youtubeClientSecret = ref('');
const showYouTubeClientID = ref(false);
const showYouTubeClientSecret = ref(false);
const streamingTitle = ref('');
const clientID = ref('');
const clientSecret = ref('');
const snackbar = ref(false);
const snackbarText = ref('');

const localBasePaths = ref(['']);
const originalLocalBasePaths = ref([]);

const videoQualityOptions = [
	{ quality: 360, name: '360p', width: 640 },
	{ quality: 480, name: '480p', width: 854 },
	{ quality: 720, name: '720p', width: 1280 },
	{ quality: 1080, name: '1080p', width: 1920 },
	{ quality: 1440, name: '1440p', width: 2560 },
	{ quality: 2160, name: '2160p', width: 3840 },
];

const obsSize = computed(() => {
	const option = videoQualityOptions.find(q => q.quality === selectedVideoQuality.value) ?? videoQualityOptions[3];
	return `${option.width}×${option.quality}`;
});

const restartTips = [
	{
		service: 'YouTube', icon: 'mdi-youtube', color: '#ff0000',
		text: 'Recommended for YouTube: 11 hours 55 minutes. YouTube only saves a recording of streams that are shorter than 12 hours.',
	},
	{
		service: 'Twitch', icon: 'mdi-twitch', color: '#9146ff',
		text: 'Recommended for Twitch: 47 hours 55 minutes. Twitch limits every stream to 48 hours.',
	},
];
// Set by hand, because the tooltip's own click handling would close a tip that hovering just opened
const openTip = ref(null);
const toggleTip = (service, isOpen) => {
	if (isOpen) openTip.value = service;
	else if (openTip.value === service) openTip.value = null;
};

// Form copies of the saved sections. The open incident and the last announced version belong to the server.
const obs = ref({});
const notifications = ref({});

const obsRestartHours = computed({
	get: () => Math.floor((obs.value.restart_minutes ?? 0) / 60),
	set: hours => { obs.value.restart_minutes = (hours ?? 0) * 60 + obsRestartMinutes.value; },
});
const obsRestartMinutes = computed({
	get: () => (obs.value.restart_minutes ?? 0) % 60,
	set: minutes => { obs.value.restart_minutes = obsRestartHours.value * 60 + (minutes ?? 0); },
});

// Cleared number fields are null and keep their saved value
const withSaved = (values, saved) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value ?? saved[key]]));
const isChanged = (values, saved) => Object.entries(values).some(([key, value]) => (value ?? saved[key]) !== saved[key]);

const showWebhook = ref(false);
const isTestingWebhook = ref(false);
const isWebhookValid = computed(() =>
	/^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/.test(notifications.value.discord_webhook_url),
);

const isPingValid = computed(() => /^\d{17,20}$/.test(notifications.value.ping_id));

const notificationTypes = [
	{ key: 'fallback', title: 'Videos stopped playing', text: 'OBS switched to the fallback scene, or back by itself. Needs the scene switch under Stream Automation.' },
	{ key: 'stream', title: 'The stream ended unexpectedly', text: 'Also tells you whether it could be started again. Needs the player to be open in OBS.' },
	{ key: 'youtube', title: 'YouTube problems', text: 'Your cookies have expired, or YouTube blocks playback.' },
	{ key: 'update', title: 'New AlwaysOnTV version', text: 'Needs the update check under Updates.' },
];

const testWebhook = async () => {
	try {
		isTestingWebhook.value = true;
		const { discord_webhook_url, ping_enabled, ping_type, ping_id } = notifications.value;
		await ky.post('settings/test-notification', {
			json: { discord_webhook_url, ...(ping_enabled && { ping: { type: ping_type, id: ping_id } }) },
		}).json();
		showSnackbar('Test message sent.');
	} catch (error) {
		showSnackbar(error.message);
	} finally {
		isTestingWebhook.value = false;
	}
};

// Turned on, but without the value it needs
const incompleteSections = computed(() => toSet({
	automation: (obs.value.restart_enabled && !obs.value.restart_minutes) || (obs.value.fallback_enabled && !obs.value.fallback_scene),
	notifications: notifications.value.discord_enabled && (!isWebhookValid.value || (notifications.value.ping_enabled && !isPingValid.value)),
	security: passwordRequired.value,
}));

const obsAlert = computed(() => {
	const player = state.obs?.player;
	if (!player) {
		return {
			color: 'info', icon: 'mdi-lan-disconnect',
			text: 'No player is open in OBS. Set it up under OBS Setup first.',
		};
	}
	if (player.level < 5) {
		return {
			color: 'warning', icon: 'mdi-lock-alert',
			text: 'The player needs your permission. In OBS, open the properties of the browser source, set "Page permissions" to '
				+ '"Full access to OBS" and leave "Shutdown source when not visible" and "Refresh browser when scene becomes active" unticked.',
		};
	}
	return { color: 'success', icon: 'mdi-check', text: 'The player in OBS is connected and has full access.' };
});

const obsSceneHint = computed(() => {
	const scenes = state.obs?.player?.scenes ?? [];
	const scene = obs.value.fallback_scene;
	return scene && scenes.length && !scenes.includes(scene)
		? 'OBS has no scene with this name'
		: 'Pick a scene or type its exact name';
});

const playbackModeOptions = [
	{ mode: 'stream', name: 'Stream (DASH)' },
	{ mode: 'download', name: 'Download first' },
];

const prefetchOptions = Array.from({ length: 10 }, (v, i) => i + 1);

const twitchCallbackURL = new URL('auth/connect/twitch/callback', new URL(API_URL, window.location.href)).href;
const youtubeCallbackURL = new URL('auth/connect/youtube/callback', new URL(API_URL, window.location.href)).href;

const youtubeCredentialsSaved = computed(() => Boolean(settingsData.value?.youtube?.client_id && settingsData.value?.youtube?.client_secret));

const canAuthenticate = computed(() => !!clientID.value && !!clientSecret.value);

const changedSections = computed(() => {
	const saved = settingsData.value;
	const currentPaths = localBasePaths.value.filter(p => p.trim() !== '');
	const originalPaths = originalLocalBasePaths.value.filter(p => p.trim() !== '');

	return toSet({
		'playback': useRandomPlaylist.value !== saved.use_random_playlist ||
			useEntireRandomPlaylist.value !== saved.use_entire_random_playlist ||
			selectedVideoQuality.value !== saved.max_video_quality ||
			prefetchQueueAmount.value !== saved.prefetch_queue_amount ||
			youtubePlaybackMode.value !== (saved.youtube_playback_mode ?? 'stream') ||
			localMediaFallback.value !== (saved.local_media_fallback ?? false),
		'local-media': JSON.stringify(currentPaths.sort()) !== JSON.stringify(originalPaths.sort()),
		'automation': isChanged(obs.value, saved.obs),
		'twitch': streamingTitle.value !== saved.twitch?.title_replacement ||
			twitchEnabled.value !== saved.twitch?.enabled ||
			clientID.value !== saved.twitch?.client_id ||
			clientSecret.value !== saved.twitch?.client_secret,
		'youtube': youtubeEnabled.value !== (saved.youtube?.enabled ?? false) ||
			youtubeTitle.value !== (saved.youtube?.title_replacement ?? '') ||
			youtubeClientID.value !== (saved.youtube?.client_id ?? '') ||
			youtubeClientSecret.value !== (saved.youtube?.client_secret ?? ''),
		'notifications': isChanged(notifications.value, saved.notifications),
		'security': passwordEnabled.value !== (saved.password_enabled ?? true) || newPassword.value !== '',
		'updates': updateCheckEnabled.value !== (saved.update_check_enabled ?? true),
	});
});

const canSave = computed(() => changedSections.value.size > 0 && incompleteSections.value.size === 0);

const channelNameAndLogin = computed(() => {
	const twitch = settingsData.value?.twitch?.data;

	if (!twitch) return 'Not connected';

	return `${twitch.display_name} (${twitch.login})`;
});

const getSettings = async () => {
	try {
		isLoading.value = true;
		settingsData.value = await ky.get('settings').json();
		streamingTitle.value = settingsData.value.twitch?.title_replacement || '';
		twitchEnabled.value = settingsData.value.twitch?.enabled || false;
		clientID.value = settingsData.value.twitch?.client_id || '';
		clientSecret.value = settingsData.value.twitch?.client_secret || '';
		youtubeEnabled.value = settingsData.value.youtube?.enabled ?? false;
		youtubeTitle.value = settingsData.value.youtube?.title_replacement ?? '';
		youtubeClientID.value = settingsData.value.youtube?.client_id ?? '';
		youtubeClientSecret.value = settingsData.value.youtube?.client_secret ?? '';
		useRandomPlaylist.value = settingsData.value.use_random_playlist ?? true;
		useEntireRandomPlaylist.value = settingsData.value.use_entire_random_playlist ?? false;
		selectedVideoQuality.value = videoQualityOptions.find(q => q.quality === settingsData.value.max_video_quality)?.quality || 1080;
		prefetchQueueAmount.value = settingsData.value.prefetch_queue_amount ?? 1;
		youtubePlaybackMode.value = settingsData.value.youtube_playback_mode ?? 'stream';
		localMediaFallback.value = settingsData.value.local_media_fallback ?? false;
		passwordEnabled.value = settingsData.value.password_enabled ?? true;
		updateCheckEnabled.value = settingsData.value.update_check_enabled ?? true;
		newPassword.value = '';

		obs.value = { ...settingsData.value.obs };
		delete obs.value.incident;
		notifications.value = { ...settingsData.value.notifications };
		delete notifications.value.last_version;

		const loadedPaths = settingsData.value.local_media?.base_paths || [];
		localBasePaths.value = loadedPaths.length > 0 ? [...loadedPaths] : [''];
		originalLocalBasePaths.value = [...loadedPaths];
		isLoaded.value = true;
	} catch (error) {
		showSnackbar(`Error loading settings: ${await error?.response?.text() || error.message}`);
	} finally {
		isLoading.value = false;
	}
};

onMounted(() => {
	getSettings();
	fetchCookies();
	fetchYtDlp();
});

const showSnackbar = text => {
	snackbarText.value = text;
	snackbar.value = true;
};

const addPath = () => {
	localBasePaths.value.push('');
};

const removePath = index => {
	if (localBasePaths.value.length > 1) {
		localBasePaths.value.splice(index, 1);
	} else if (localBasePaths.value.length === 1) {
		localBasePaths.value[0] = '';
	}
};

const openAuth = service => {
	isAuthenticating.value = service;

	const authWindow = window.open(`${API_URL}auth/connect/${service}`, 'authWindow');

	const onMessage = async event => {
		if (event.source !== authWindow || event.origin !== window.location.origin) return;

		window.removeEventListener('message', onMessage);
		authWindow.close();
		isAuthenticating.value = false;

		const { data } = event;
		showSnackbar(data.status === 200 ? data.message : `Error ${data.status}: ${data.message}`);

		if (data.status === 200) await getSettings();
	};

	const checkWindowClosed = setInterval(() => {
		if (!authWindow || authWindow.closed) {
			isAuthenticating.value = false;
			window.removeEventListener('message', onMessage);
			clearInterval(checkWindowClosed);
		}
	}, 100);

	window.addEventListener('message', onMessage);
};

const saveSettings = async () => {
	try {
		isLoading.value = true;

		const pathsToSave = localBasePaths.value.filter(p => p && p.trim() !== '');

		await ky.post('settings', {
			json: {
				title_replacement: streamingTitle.value,
				twitch_enabled: twitchEnabled.value,
				youtube_enabled: youtubeEnabled.value,
				youtube_title_replacement: youtubeTitle.value,
				youtube_client_id: youtubeClientID.value,
				youtube_client_secret: youtubeClientSecret.value,
				client_id: clientID.value,
				client_secret: clientSecret.value,
				use_random_playlist: useRandomPlaylist.value,
				use_entire_random_playlist: useEntireRandomPlaylist.value,
				max_video_quality: selectedVideoQuality.value,
				prefetch_queue_amount: prefetchQueueAmount.value,
				youtube_playback_mode: youtubePlaybackMode.value,
				local_media_fallback: localMediaFallback.value,
				local_base_paths: pathsToSave,
				obs: withSaved(obs.value, settingsData.value.obs),
				notifications: {
					...withSaved(notifications.value, settingsData.value.notifications),
					// The server refuses invalid values, also those left in a field while turned off
					...(!isWebhookValid.value && { discord_webhook_url: '' }),
					...(!isPingValid.value && { ping_id: '' }),
				},
				password_enabled: passwordEnabled.value,
				update_check_enabled: updateCheckEnabled.value,
				...(newPassword.value && { password: newPassword.value }),
			},
		}).json();

		if (newPassword.value) savePassword(newPassword.value);

		await getSettings();
		emitter.$emit('update_settings_changed');
		showSnackbar('Successfully updated settings.');

	} catch (error) {
		showSnackbar(`Error saving settings: ${await error?.response?.text() || error.message}`);
	} finally {
		isLoading.value = false;
	}
};

const toggleCheckbox = changedCheckbox => {
	if (changedCheckbox === 'useRandomPlaylist' && useRandomPlaylist.value) {
		useEntireRandomPlaylist.value = false;
	} else if (changedCheckbox === 'useEntireRandomPlaylist' && useEntireRandomPlaylist.value) {
		useRandomPlaylist.value = false;
	}
};

</script>

<style scoped>
/* A card cuts off its content by default, which would keep the search bar from sticking */
/* The tabs next to the settings need some room */
.settings-card {
  width: 60%;
  max-width: 1000px;
  overflow: visible;
}

@media (max-width: 1279.98px) {
  .settings-card {
    width: calc(100% - 16px);
  }
}

.search-bar {
  position: sticky;
  top: var(--v-layout-top, 64px);
  z-index: 2;
  border-radius: inherit;
  background: rgb(var(--v-theme-surface));
}

.save-bar {
  position: sticky;
  bottom: var(--v-layout-bottom, 0);
  z-index: 2;
  border-top: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: inherit;
  background: rgb(var(--v-theme-surface));
}

.tab--match {
  color: rgb(var(--v-theme-primary));
  font-weight: bold;
}

.tab--dimmed:not(:hover, :focus-visible) {
  opacity: 0.35;
}

.v-row + .v-row {
  margin-top: 8px;
}

.v-btn.step-btn {
  font-size: 0.875rem;
  font-weight: 500;
}

.cookie-input :deep(textarea) {
  font-family: monospace;
  font-size: 0.8rem;
}

kbd {
  padding: 0 6px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.4);
  border-radius: 4px;
  font-family: monospace;
}
</style>
