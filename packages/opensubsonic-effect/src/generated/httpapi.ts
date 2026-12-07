import * as Schema from "effect/Schema"
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware, HttpApiSchema, HttpApiSecurity, OpenApi } from "effect/http-api"

export type SubsonicSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok" } & { readonly [x: string]: Schema.Json }

export const SubsonicSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "SubsonicSuccessResponse" })

export type SubsonicError = { readonly "code": 0 | 10 | 20 | 30 | 40 | 41 | 42 | 43 | 44 | 50 | 60 | 70, readonly "message"?: string, readonly "helpUrl"?: string } & { readonly [x: string]: Schema.Json }

export const SubsonicError = Schema.StructWithRest(Schema.Struct({ "code": Schema.Literals([0, 10, 20, 30, 40, 41, 42, 43, 44, 50, 60, 70]).annotate({ "description": "The error code.\n* 0: A generic error.\n* 10: Required parameter is missing.\n* 20: Incompatible Subsonic REST protocol version. Client must upgrade.\n* 30: Incompatible Subsonic REST protocol version. Server must upgrade.\n* 40: Wrong username or password.\n* 41: Token authentication not supported for LDAP users.\n* 42: Provided authentication mechanism not supported.\n* 43: Multiple conflicting authentication mechanisms provided.\n* 44: Invalid API key.\n* 50: User is not authorized for the given operation.\n* 60: The trial period for the Subsonic server is over. Please upgrade to Subsonic Premium. Visit subsonic.org for details.\n* 70: The requested data was not found." }), "message": Schema.optionalKey(Schema.String.annotate({ "description": "The optional error message" })), "helpUrl": Schema.optionalKey(Schema.String.annotate({ "description": "A URL (documentation, configuration, etc) which may provide additional context for the error)" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "examples": [{ "code": 42, "message": "Authentication mechanism not supported. Use API keys", "helpUrl": "https://example.org/users/apiKey" }], "identifier": "SubsonicError" })

export type SubsonicFailureResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "failed", readonly "error": SubsonicError } & { readonly [x: string]: Schema.Json }

export const SubsonicFailureResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("failed").annotate({ "description": "The command result. `failed`" }), "error": SubsonicError }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "SubsonicFailureResponse" })

export type SubsonicResponse = { readonly "subsonic-response"?: SubsonicSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const SubsonicResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([SubsonicSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Common answer wrapper.", "identifier": "SubsonicResponse" })

export type GenericMediaType = "music" | "video" | "podcast" | "audiobook"

export const GenericMediaType = Schema.Literals(["music", "video", "podcast", "audiobook"]).annotate({ "description": "The generic type of media [music/podcast/audiobook/video]", "identifier": "GenericMediaType" })

export type MediaType = "song" | "album" | "artist"

export const MediaType = Schema.Literals(["song", "album", "artist"]).annotate({ "description": "Note: If you support `musicBrainzId` you must support this field to ensure clients knows what the ID refers to.", "identifier": "MediaType" })

export type ItemGenre = { readonly "name": string } & { readonly [x: string]: Schema.Json }

export const ItemGenre = Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "Genre name" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A genre returned in list of genres for an item.", "identifier": "ItemGenre" })

export type ArtistID3 = { readonly "id": string, readonly "name": string, readonly "coverArt"?: string, readonly "artistImageUrl"?: string, readonly "albumCount"?: number, readonly "starred"?: string, readonly "musicBrainzId"?: string, readonly "sortName"?: string, readonly "disambiguation"?: string, readonly "roles"?: globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json }

export const ArtistID3 = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the artist" }), "name": Schema.String.annotate({ "description": "The artist name." }), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A covertArt id." })), "artistImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "An url to an external image source." })), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Artist album count." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the artist was starred. [ISO 8601]", "format": "date-time" })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The artist MusicBrainzID." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The artist sort name." })), "disambiguation": Schema.optionalKey(Schema.String.annotate({ "description": "A short human-readable comment, meant to be shown to users to distinguish between artists with the same name (e.g. 'French electronic duo')." })), "roles": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all roles this artist has in the library." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "An artist from ID3 tags.", "identifier": "ArtistID3" })

export type Contributor = { readonly "role": string, readonly "subRole"?: string, readonly "artist": ArtistID3 } & { readonly [x: string]: Schema.Json }

export const Contributor = Schema.StructWithRest(Schema.Struct({ "role": Schema.String.annotate({ "description": "The contributor role." }), "subRole": Schema.optionalKey(Schema.String.annotate({ "description": "The subRole for roles that may require it. Ex: The instrument for the performer role (TMCL/performer tags). Note: For consistency between different tag formats, the TIPL sub roles should be directly exposed in the role field." })), "artist": ArtistID3 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A contributor artist for a song or an album", "identifier": "Contributor" })

export type ReplayGain = { readonly "trackGain"?: number, readonly "albumGain"?: number, readonly "trackPeak"?: number, readonly "albumPeak"?: number, readonly "baseGain"?: number, readonly "fallbackGain"?: number } & { readonly [x: string]: Schema.Json }

export const ReplayGain = Schema.StructWithRest(Schema.Struct({ "trackGain": Schema.optionalKey(Schema.Number.annotate({ "description": "The track replay gain value. (In Db)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "albumGain": Schema.optionalKey(Schema.Number.annotate({ "description": "The album replay gain value. (In Db)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "trackPeak": Schema.optionalKey(Schema.Number.annotate({ "description": "The track peak value. (Must be positive)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumPeak": Schema.optionalKey(Schema.Number.annotate({ "description": "The album peak value. (Must be positive)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "baseGain": Schema.optionalKey(Schema.Number.annotate({ "description": "The base gain value. (In Db) (Ogg Opus Output Gain for example)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "fallbackGain": Schema.optionalKey(Schema.Number.annotate({ "description": "An optional fallback gain that clients should apply when the corresponding gain value is missing. (Can be computed from the tracks or exposed as an user setting.)" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "The replay gain data of a song. Note: If the data is not present the field must be ommited in the answer. (But the replayGain field on Child must always be present)", "identifier": "ReplayGain" })

export type ExplicitStatus = "clean" | "explicit" | ""

export const ExplicitStatus = Schema.Literals(["clean", "explicit", ""]).annotate({ "description": "Returns “explicit”, “clean” or “”. (For songs extracted from tags “ITUNESADVISORY”: 1 = explicit, 2 = clean, MP4 “rtng”: 1 or 4 = explicit, 2 = clean. See `albumID3` for albums)", "identifier": "ExplicitStatus" })

export type Child = { readonly "id": string, readonly "parent"?: string, readonly "isDir": boolean, readonly "title": string, readonly "album"?: string, readonly "artist"?: string, readonly "track"?: number, readonly "year"?: number, readonly "genre"?: string, readonly "coverArt"?: string, readonly "size"?: number, readonly "contentType"?: string, readonly "suffix"?: string, readonly "transcodedContentType"?: string, readonly "transcodedSuffix"?: string, readonly "duration"?: number, readonly "bitRate"?: number, readonly "bitDepth"?: number, readonly "samplingRate"?: number, readonly "channelCount"?: number, readonly "path"?: string, readonly "isVideo"?: boolean, readonly "userRating"?: number, readonly "averageRating"?: number, readonly "playCount"?: number, readonly "discNumber"?: number, readonly "created"?: string, readonly "starred"?: string, readonly "albumId"?: string, readonly "artistId"?: string, readonly "type"?: GenericMediaType, readonly "mediaType"?: MediaType, readonly "bookmarkPosition"?: number, readonly "originalWidth"?: number, readonly "originalHeight"?: number, readonly "played"?: string, readonly "bpm"?: number, readonly "comment"?: string, readonly "sortName"?: string, readonly "musicBrainzId"?: string, readonly "isrc"?: globalThis.ReadonlyArray<string>, readonly "genres"?: globalThis.ReadonlyArray<ItemGenre>, readonly "artists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayArtist"?: string, readonly "albumArtists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayAlbumArtist"?: string, readonly "contributors"?: globalThis.ReadonlyArray<Contributor>, readonly "displayComposer"?: string, readonly "moods"?: globalThis.ReadonlyArray<string>, readonly "replayGain"?: ReplayGain, readonly "explicitStatus"?: ExplicitStatus, readonly "works"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "musicBrainzId"?: string } & { readonly [x: string]: Schema.Json }>, readonly "movements"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "number"?: number, readonly "count"?: number } & { readonly [x: string]: Schema.Json }>, readonly "groupings"?: globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json }

export const Child = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the media." }), "parent": Schema.optionalKey(Schema.String.annotate({ "description": "The id of the parent (folder/album)" })), "isDir": Schema.Boolean.annotate({ "description": "The media is a directory" }), "title": Schema.String.annotate({ "description": "The media name." }), "album": Schema.optionalKey(Schema.String.annotate({ "description": "The album name." })), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name." })), "track": Schema.optionalKey(Schema.Number.annotate({ "description": "The track number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The media year." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "The media genre" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "The coverArt id." })), "size": Schema.optionalKey(Schema.Number.annotate({ "description": "A file size of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "contentType": Schema.optionalKey(Schema.String.annotate({ "description": "The mimeType of the media." })), "suffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the media." })), "transcodedContentType": Schema.optionalKey(Schema.String.annotate({ "description": "The transcoded mediaType if transcoding should happen." })), "transcodedSuffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the transcoded media." })), "duration": Schema.optionalKey(Schema.Number.annotate({ "description": "The duration of the media in seconds." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The bitrate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitDepth": Schema.optionalKey(Schema.Number.annotate({ "description": "The bit depth of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "samplingRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The sampling rate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "channelCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The number of channels of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "path": Schema.optionalKey(Schema.String.annotate({ "description": "The full path of the media." })), "isVideo": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Media is a video" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating of the media [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "averageRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The average rating of the media [1.0-5.0]" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The play count." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "discNumber": Schema.optionalKey(Schema.Number.annotate({ "description": "The disc number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "created": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was created. [ISO 8601]", "format": "date-time" })), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was starred. [ISO 8601]", "format": "date-time" })), "albumId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding album id" })), "artistId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding artist id" })), "type": Schema.optionalKey(GenericMediaType), "mediaType": Schema.optionalKey(MediaType), "bookmarkPosition": Schema.optionalKey(Schema.Number.annotate({ "description": "The bookmark position in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalWidth": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Width" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalHeight": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Height" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "played": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was last played. [ISO 8601]", "format": "date-time" })), "bpm": Schema.optionalKey(Schema.Number.annotate({ "description": "The BPM of the song." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "The comment tag of the song." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The song sort name." })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The track MusicBrainzID." })), "isrc": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The track ISRC(s).", "examples": [["USSM18300073", "DELV42300297"]] })), "genres": Schema.optionalKey(Schema.Array(ItemGenre).annotate({ "description": "The list of all genres of the song." })), "artists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all song artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display artist." })), "albumArtists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all album artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayAlbumArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display album artist." })), "contributors": Schema.optionalKey(Schema.Array(Contributor).annotate({ "description": "The list of all contributor artists of the song." })), "displayComposer": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display composer." })), "moods": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all moods of the song." })), "replayGain": Schema.optionalKey(Schema.suspend((): Schema.Codec<ReplayGain> => ReplayGain).annotate({ "description": "The replay gain data of the song." })), "explicitStatus": Schema.optionalKey(ExplicitStatus), "works": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The work name." }), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The MusicBrainz Work ID." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A work associated with a song." })).annotate({ "description": "The list of works associated with the song." })), "movements": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The movement name." }), "number": Schema.optionalKey(Schema.Number.annotate({ "description": "The movement number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The total number of movements." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A movement associated with a song." })).annotate({ "description": "The list of movements associated with the song." })), "groupings": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of groupings associated with the song." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A media.", "identifier": "Child" })

export type PlaylistWithSongs = { readonly "id": string, readonly "name": string, readonly "comment"?: string, readonly "owner"?: string, readonly "public"?: boolean, readonly "songCount": number, readonly "duration": number, readonly "created": string, readonly "changed": string, readonly "coverArt"?: string, readonly "allowedUser"?: globalThis.ReadonlyArray<string>, readonly "readonly"?: boolean, readonly "validUntil"?: string, readonly "entry"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const PlaylistWithSongs = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "Id of the playlist" }), "name": Schema.String.annotate({ "description": "Name of the playlist" }), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "A comment" })), "owner": Schema.optionalKey(Schema.String.annotate({ "description": "Owner of the playlist" })), "public": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Is the playlist public" })), "songCount": Schema.Number.annotate({ "description": "number of songs" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "duration": Schema.Number.annotate({ "description": "Playlist duration in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "created": Schema.String.annotate({ "description": "Creation date [ISO 8601]", "format": "date-time" }), "changed": Schema.String.annotate({ "description": "Last changed date [ISO 8601]", "format": "date-time" }), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A cover Art Id" })), "allowedUser": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "A list of allowed usernames" })), "readonly": Schema.optionalKey(Schema.Boolean.annotate({ "description": "[OS] If true the playlist cannot be edited by the current user" })), "validUntil": Schema.optionalKey(Schema.String.annotate({ "description": "[OS] Date the playlist contents are considered valid until [ISO 8601]. Empty or absent means no caching guarantee.", "format": "date-time" })), "entry": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The list of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Playlist.", "identifier": "PlaylistWithSongs" })

export type CreatePlaylistSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "playlist": PlaylistWithSongs } & { readonly [x: string]: Schema.Json }

export const CreatePlaylistSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "playlist": PlaylistWithSongs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "CreatePlaylistSuccessResponse" })

export type CreatePlaylistResponse = { readonly "subsonic-response"?: CreatePlaylistSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const CreatePlaylistResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([CreatePlaylistSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested playlist element on success.", "identifier": "CreatePlaylistResponse" })

export type Share = { readonly "id": string, readonly "url": string, readonly "description"?: string, readonly "username": string, readonly "created": string, readonly "expires"?: string, readonly "lastVisited"?: string, readonly "visitCount": number, readonly "entry"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const Share = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The share Id" }), "url": Schema.String.annotate({ "description": "The share url" }), "description": Schema.optionalKey(Schema.String.annotate({ "description": "A description" })), "username": Schema.String.annotate({ "description": "The username" }), "created": Schema.String.annotate({ "description": "Creation date [ISO 8601]", "format": "date-time" }), "expires": Schema.optionalKey(Schema.String.annotate({ "description": "Share expiration [ISO 8601]", "format": "date-time" })), "lastVisited": Schema.optionalKey(Schema.String.annotate({ "description": "Last visit [ISO 8601]", "format": "date-time" })), "visitCount": Schema.Number.annotate({ "description": "Visit count" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "entry": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "A list of share" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Share.", "identifier": "Share" })

export type Shares = { readonly "share"?: globalThis.ReadonlyArray<Share> } & { readonly [x: string]: Schema.Json }

export const Shares = Schema.StructWithRest(Schema.Struct({ "share": Schema.optionalKey(Schema.Array(Share).annotate({ "description": "A list of share" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Shares.", "identifier": "Shares" })

export type CreateSharesSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "shares": Shares } & { readonly [x: string]: Schema.Json }

export const CreateSharesSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "shares": Shares }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "CreateSharesSuccessResponse" })

export type CreateSharesResponse = { readonly "subsonic-response"?: CreateSharesSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const CreateSharesResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([CreateSharesSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested shares element on success. Which in turns contains a single share element for the newly created share", "identifier": "CreateSharesResponse" })

export type SonicMatch = { readonly "entry": Child, readonly "similarity": number } & { readonly [x: string]: Schema.Json }

export const SonicMatch = Schema.StructWithRest(Schema.Struct({ "entry": Child, "similarity": Schema.Number.annotate({ "description": "The normalized similarity score (1.0 = same exact song, 0.0 = most different). For getSonicSimilarTracks, relative to the query song. For findSonicPath, relative to the starting song. Returns -1 when similarity is not supported by the server." }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(-1).annotate({ "expected": "a value greater than or equal to -1" })).check(Schema.isLessThanOrEqualTo(1).annotate({ "expected": "a value less than or equal to 1" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A sonic match entry, containing a Child entry object and a normalized similarity score.", "identifier": "SonicMatch" })

export type FindSonicPathSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "sonicMatch": globalThis.ReadonlyArray<SonicMatch> } & { readonly [x: string]: Schema.Json }

export const FindSonicPathSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "sonicMatch": Schema.Array(SonicMatch).annotate({ "description": "An ordered list of songs with similarity values." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "FindSonicPathSuccessResponse" })

export type FindSonicPathResponse = { readonly "subsonic-response"?: FindSonicPathSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const FindSonicPathResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([FindSonicPathSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a direct `sonicMatch` array on success.", "identifier": "FindSonicPathResponse" })

export type RecordLabel = { readonly "name": string } & { readonly [x: string]: Schema.Json }

export const RecordLabel = Schema.StructWithRest(Schema.Struct({ "name": Schema.String }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A record label for an album.", "identifier": "RecordLabel" })

export type ItemDate = { readonly "year"?: number, readonly "month"?: number, readonly "day"?: number } & { readonly [x: string]: Schema.Json }

export const ItemDate = Schema.StructWithRest(Schema.Struct({ "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The year" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "month": Schema.optionalKey(Schema.Number.annotate({ "description": "The month (1-12)" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(12).annotate({ "expected": "a value less than or equal to 12" }))), "day": Schema.optionalKey(Schema.Number.annotate({ "description": "The day (1-31)" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(31).annotate({ "expected": "a value less than or equal to 31" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A date for a media item that may be just a year, or year-month, or full date.", "identifier": "ItemDate" })

export type DiscTitle = { readonly "disc": number, readonly "title": string, readonly "coverArt"?: string } & { readonly [x: string]: Schema.Json }

export const DiscTitle = Schema.StructWithRest(Schema.Struct({ "disc": Schema.Number.annotate({ "description": "The disc number." }).check(Schema.isInt().annotate({ "expected": "an integer" })), "title": Schema.String.annotate({ "description": "The name of the disc." }), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "The cover art ID of the disc." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A disc title for an album with an optional cover art", "identifier": "DiscTitle" })

export type AlbumID3WithSongs = { readonly "id": string, readonly "name": string, readonly "version"?: string, readonly "artist"?: string, readonly "artistId"?: string, readonly "coverArt"?: string, readonly "songCount": number, readonly "duration": number, readonly "playCount"?: number, readonly "created": string, readonly "starred"?: string, readonly "year"?: number, readonly "genre"?: string, readonly "played"?: string, readonly "userRating"?: number, readonly "recordLabels"?: globalThis.ReadonlyArray<RecordLabel>, readonly "musicBrainzId"?: string, readonly "genres"?: globalThis.ReadonlyArray<ItemGenre>, readonly "artists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayArtist"?: string, readonly "releaseTypes"?: globalThis.ReadonlyArray<string>, readonly "moods"?: globalThis.ReadonlyArray<string>, readonly "sortName"?: string, readonly "originalReleaseDate"?: ItemDate, readonly "releaseDate"?: ItemDate, readonly "isCompilation"?: boolean, readonly "explicitStatus"?: ExplicitStatus, readonly "discTitles"?: globalThis.ReadonlyArray<DiscTitle>, readonly "song": globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const AlbumID3WithSongs = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the album" }), "name": Schema.String.annotate({ "description": "The album name." }), "version": Schema.optionalKey(Schema.String.annotate({ "description": "The album version name (Remastered, Anniversary Box Set, …)." })), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "Artist name." })), "artistId": Schema.optionalKey(Schema.String.annotate({ "description": "The id of the artist" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A covertArt id." })), "songCount": Schema.Number.annotate({ "description": "Number of songs" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "duration": Schema.Number.annotate({ "description": "Total duration of the album in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Number of play of the album" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "created": Schema.String.annotate({ "description": "Date the album was added. [ISO 8601]", "format": "date-time" }), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was added. [ISO 8601]", "format": "date-time" })), "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The album year" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "The album genre" })), "played": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was last played. [ISO 8601]", "format": "date-time" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating of the album. [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "recordLabels": Schema.optionalKey(Schema.Array(RecordLabel).annotate({ "description": "The labels producing the album." })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The album MusicBrainzID." })), "genres": Schema.optionalKey(Schema.Array(ItemGenre).annotate({ "description": "The list of all genres of the album." })), "artists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all album artists of the album." })), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display artist." })), "releaseTypes": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The types of this album release. (Album, Compilation, EP, Remix, …)." })), "moods": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all moods of the album." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The album sort name." })), "originalReleaseDate": Schema.optionalKey(Schema.suspend((): Schema.Codec<ItemDate> => ItemDate).annotate({ "description": "Date the album was originally released." })), "releaseDate": Schema.optionalKey(Schema.suspend((): Schema.Codec<ItemDate> => ItemDate).annotate({ "description": "Date the specific edition of the album was released. Note: for files using ID3 tags, releaseDate should generally be read from the TDRL tag. Servers that use a different source for this field should document the behavior." })), "isCompilation": Schema.optionalKey(Schema.Boolean.annotate({ "description": "True if the album is a compilation." })), "explicitStatus": Schema.optionalKey(ExplicitStatus), "discTitles": Schema.optionalKey(Schema.Array(DiscTitle).annotate({ "description": "The list of all disc titles of the album." })), "song": Schema.Array(Child).annotate({ "description": "The list of songs" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Album with songs.", "identifier": "AlbumID3WithSongs" })

export type GetAlbumSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "album": AlbumID3WithSongs } & { readonly [x: string]: Schema.Json }

export const GetAlbumSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "album": AlbumID3WithSongs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetAlbumSuccessResponse" })

export type GetAlbumResponse = { readonly "subsonic-response"?: GetAlbumSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetAlbumResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetAlbumSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested album element on success.", "identifier": "GetAlbumResponse" })

export type AlbumInfo = { readonly "notes"?: string, readonly "musicBrainzId"?: string, readonly "lastFmUrl"?: string, readonly "smallImageUrl"?: string, readonly "mediumImageUrl"?: string, readonly "largeImageUrl"?: string } & { readonly [x: string]: Schema.Json }

export const AlbumInfo = Schema.StructWithRest(Schema.Struct({ "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Album notes" })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "Album musicBrainzId" })), "lastFmUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Album lastFmUrl" })), "smallImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Album smallImageUrl" })), "mediumImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Album mediumImageUrl" })), "largeImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Album largeImageUrl" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Album info.", "identifier": "AlbumInfo" })

export type GetAlbumInfoSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "albumInfo": AlbumInfo } & { readonly [x: string]: Schema.Json }

export const GetAlbumInfoSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "albumInfo": AlbumInfo }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetAlbumInfoSuccessResponse" })

export type GetAlbumInfoResponse = { readonly "subsonic-response"?: GetAlbumInfoSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetAlbumInfoResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetAlbumInfoSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested albumInfo element on success.", "identifier": "GetAlbumInfoResponse" })

export type AlbumListType = "random" | "newest" | "highest" | "frequent" | "recent" | "alphabeticalByName" | "alphabeticalByArtist" | "starred" | "byYear" | "byGenre"

export const AlbumListType = Schema.Literals(["random", "newest", "highest", "frequent", "recent", "alphabeticalByName", "alphabeticalByArtist", "starred", "byYear", "byGenre"]).annotate({ "description": "The list type. Must be one of the following: random, newest, highest, frequent, recent. Since 1.8.0 you can also use alphabeticalByName or alphabeticalByArtist to page through all albums alphabetically, and starred to retrieve starred albums. Since 1.10.1 you can use byYear and byGenre to list albums in a given year range or genre.", "identifier": "AlbumListType" })

export type AlbumList = { readonly "album"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const AlbumList = Schema.StructWithRest(Schema.Struct({ "album": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Artist albums" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Album list.", "identifier": "AlbumList" })

export type GetAlbumListSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "albumList": AlbumList } & { readonly [x: string]: Schema.Json }

export const GetAlbumListSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "albumList": AlbumList }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetAlbumListSuccessResponse" })

export type GetAlbumListResponse = { readonly "subsonic-response"?: GetAlbumListSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetAlbumListResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetAlbumListSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested albumList element on success.", "identifier": "GetAlbumListResponse" })

export type AlbumID3 = { readonly "id": string, readonly "name": string, readonly "version"?: string, readonly "artist"?: string, readonly "artistId"?: string, readonly "coverArt"?: string, readonly "songCount": number, readonly "duration": number, readonly "playCount"?: number, readonly "created": string, readonly "starred"?: string, readonly "year"?: number, readonly "genre"?: string, readonly "played"?: string, readonly "userRating"?: number, readonly "recordLabels"?: globalThis.ReadonlyArray<RecordLabel>, readonly "musicBrainzId"?: string, readonly "genres"?: globalThis.ReadonlyArray<ItemGenre>, readonly "artists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayArtist"?: string, readonly "releaseTypes"?: globalThis.ReadonlyArray<string>, readonly "moods"?: globalThis.ReadonlyArray<string>, readonly "sortName"?: string, readonly "originalReleaseDate"?: ItemDate, readonly "releaseDate"?: ItemDate, readonly "isCompilation"?: boolean, readonly "explicitStatus"?: ExplicitStatus, readonly "discTitles"?: globalThis.ReadonlyArray<DiscTitle>, readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const AlbumID3 = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the album" }), "name": Schema.String.annotate({ "description": "The album name." }), "version": Schema.optionalKey(Schema.String.annotate({ "description": "The album version name (Remastered, Anniversary Box Set, …)." })), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "Artist name." })), "artistId": Schema.optionalKey(Schema.String.annotate({ "description": "The id of the artist" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A covertArt id." })), "songCount": Schema.Number.annotate({ "description": "Number of songs" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "duration": Schema.Number.annotate({ "description": "Total duration of the album in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Number of play of the album" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "created": Schema.String.annotate({ "description": "Date the album was added. [ISO 8601]", "format": "date-time" }), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was added. [ISO 8601]", "format": "date-time" })), "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The album year" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "The album genre" })), "played": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was last played. [ISO 8601]", "format": "date-time" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating of the album. [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "recordLabels": Schema.optionalKey(Schema.Array(RecordLabel).annotate({ "description": "The labels producing the album." })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The album MusicBrainzID." })), "genres": Schema.optionalKey(Schema.Array(ItemGenre).annotate({ "description": "The list of all genres of the album." })), "artists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all album artists of the album." })), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display artist." })), "releaseTypes": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The types of this album release. (Album, Compilation, EP, Remix, …)." })), "moods": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all moods of the album." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The album sort name." })), "originalReleaseDate": Schema.optionalKey(Schema.suspend((): Schema.Codec<ItemDate> => ItemDate).annotate({ "description": "Date the album was originally released." })), "releaseDate": Schema.optionalKey(Schema.suspend((): Schema.Codec<ItemDate> => ItemDate).annotate({ "description": "Date the specific edition of the album was released. Note: for files using ID3 tags, releaseDate should generally be read from the TDRL tag. Servers that use a different source for this field should document the behavior." })), "isCompilation": Schema.optionalKey(Schema.Boolean.annotate({ "description": "True if the album is a compilation." })), "explicitStatus": Schema.optionalKey(ExplicitStatus), "discTitles": Schema.optionalKey(Schema.Array(DiscTitle).annotate({ "description": "The list of all disc titles of the album." })), "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The list of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Album with songs.", "identifier": "AlbumID3" })

export type AlbumList2 = { readonly "album"?: globalThis.ReadonlyArray<AlbumID3> } & { readonly [x: string]: Schema.Json }

export const AlbumList2 = Schema.StructWithRest(Schema.Struct({ "album": Schema.optionalKey(Schema.Array(AlbumID3).annotate({ "description": "Artist albums" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "AlbumList2" })

export type GetAlbumList2SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "albumList2": AlbumList2 } & { readonly [x: string]: Schema.Json }

export const GetAlbumList2SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "albumList2": AlbumList2 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetAlbumList2SuccessResponse" })

export type GetAlbumList2Response = { readonly "subsonic-response"?: GetAlbumList2SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetAlbumList2Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetAlbumList2SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested albumList2 element on success.", "identifier": "GetAlbumList2Response" })

export type ArtistWithAlbumsID3 = { readonly "id": string, readonly "name": string, readonly "coverArt"?: string, readonly "artistImageUrl"?: string, readonly "albumCount"?: number, readonly "starred"?: string, readonly "musicBrainzId"?: string, readonly "sortName"?: string, readonly "disambiguation"?: string, readonly "roles"?: globalThis.ReadonlyArray<string>, readonly "album": globalThis.ReadonlyArray<AlbumID3> } & { readonly [x: string]: Schema.Json }

export const ArtistWithAlbumsID3 = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the artist" }), "name": Schema.String.annotate({ "description": "The artist name." }), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A covertArt id." })), "artistImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "An url to an external image source." })), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Artist album count." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the artist was starred. [ISO 8601]", "format": "date-time" })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The artist MusicBrainzID." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The artist sort name." })), "disambiguation": Schema.optionalKey(Schema.String.annotate({ "description": "A short human-readable comment, meant to be shown to users to distinguish between artists with the same name (e.g. 'French electronic duo')." })), "roles": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all roles this artist has in the library." })), "album": Schema.Array(AlbumID3).annotate({ "description": "Artist albums" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "An artist from ID3 tags.", "identifier": "ArtistWithAlbumsID3" })

export type GetArtistSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "artist": ArtistWithAlbumsID3 } & { readonly [x: string]: Schema.Json }

export const GetArtistSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "artist": ArtistWithAlbumsID3 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetArtistSuccessResponse" })

export type GetArtistResponse = { readonly "subsonic-response"?: GetArtistSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetArtistResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetArtistSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested artist element on success.", "identifier": "GetArtistResponse" })

export type Artist = { readonly "id": string, readonly "name": string, readonly "artistImageUrl"?: string, readonly "starred"?: string, readonly "userRating"?: number, readonly "averageRating"?: number } & { readonly [x: string]: Schema.Json }

export const Artist = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "Artist id" }), "name": Schema.String.annotate({ "description": "Artist name" }), "artistImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist image url" })), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Artist starred date [ISO 8601]", "format": "date-time" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "Artist rating [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "averageRating": Schema.optionalKey(Schema.Number.annotate({ "description": "Artist average rating [1.0-5.0]" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Artist details.", "identifier": "Artist" })

export type ArtistInfo = { readonly "biography"?: string, readonly "musicBrainzId"?: string, readonly "lastFmUrl"?: string, readonly "smallImageUrl"?: string, readonly "mediumImageUrl"?: string, readonly "largeImageUrl"?: string, readonly "similarArtist"?: globalThis.ReadonlyArray<Artist> } & { readonly [x: string]: Schema.Json }

export const ArtistInfo = Schema.StructWithRest(Schema.Struct({ "biography": Schema.optionalKey(Schema.String.annotate({ "description": "Artist biography" })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "Artist musicBrainzId" })), "lastFmUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist lastFmUrl" })), "smallImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist smallImageUrl" })), "mediumImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist mediumImageUrl" })), "largeImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist largeImageUrl" })), "similarArtist": Schema.optionalKey(Schema.Array(Artist).annotate({ "description": "Similar artists" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Artist info.", "identifier": "ArtistInfo" })

export type GetArtistInfoSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "artistInfo": ArtistInfo } & { readonly [x: string]: Schema.Json }

export const GetArtistInfoSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "artistInfo": ArtistInfo }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetArtistInfoSuccessResponse" })

export type GetArtistInfoResponse = { readonly "subsonic-response"?: GetArtistInfoSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetArtistInfoResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetArtistInfoSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested artistInfo element on success.", "identifier": "GetArtistInfoResponse" })

export type ArtistInfo2 = { readonly "biography"?: string, readonly "musicBrainzId"?: string, readonly "lastFmUrl"?: string, readonly "smallImageUrl"?: string, readonly "mediumImageUrl"?: string, readonly "largeImageUrl"?: string, readonly "similarArtist"?: globalThis.ReadonlyArray<ArtistID3> } & { readonly [x: string]: Schema.Json }

export const ArtistInfo2 = Schema.StructWithRest(Schema.Struct({ "biography": Schema.optionalKey(Schema.String.annotate({ "description": "Artist biography" })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "Artist musicBrainzId" })), "lastFmUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist lastFmUrl" })), "smallImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist smallImageUrl" })), "mediumImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist mediumImageUrl" })), "largeImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Artist largeImageUrl" })), "similarArtist": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "Similar artists" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Artist info.", "identifier": "ArtistInfo2" })

export type GetArtistInfo2SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "artistInfo2": ArtistInfo2 } & { readonly [x: string]: Schema.Json }

export const GetArtistInfo2SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "artistInfo2": ArtistInfo2 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetArtistInfo2SuccessResponse" })

export type GetArtistInfo2Response = { readonly "subsonic-response"?: GetArtistInfo2SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetArtistInfo2Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetArtistInfo2SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested artistInfo2 element on success.", "identifier": "GetArtistInfo2Response" })

export type IndexID3 = { readonly "name": string, readonly "artist"?: globalThis.ReadonlyArray<ArtistID3> } & { readonly [x: string]: Schema.Json }

export const IndexID3 = Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "Index name" }), "artist": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "Artist list" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "An indexed artist list by ID3 tags.", "identifier": "IndexID3" })

export type ArtistsID3 = { readonly "ignoredArticles"?: string, readonly "index"?: globalThis.ReadonlyArray<IndexID3> } & { readonly [x: string]: Schema.Json }

export const ArtistsID3 = Schema.StructWithRest(Schema.Struct({ "ignoredArticles": Schema.optionalKey(Schema.String.annotate({ "description": "List of ignored articles space separated" })), "index": Schema.optionalKey(Schema.Array(IndexID3).annotate({ "description": "Index list" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A list of indexed Artists.", "identifier": "ArtistsID3" })

export type GetArtistsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "artists": ArtistsID3 } & { readonly [x: string]: Schema.Json }

export const GetArtistsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "artists": ArtistsID3 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetArtistsSuccessResponse" })

export type GetArtistsResponse = { readonly "subsonic-response"?: GetArtistsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetArtistsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetArtistsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested artists element on success.", "identifier": "GetArtistsResponse" })

export type Bookmark = { readonly "position": number, readonly "username": string, readonly "comment"?: string, readonly "created": string, readonly "changed": string, readonly "entry": Child } & { readonly [x: string]: Schema.Json }

export const Bookmark = Schema.StructWithRest(Schema.Struct({ "position": Schema.Number.annotate({ "description": "Bookmark position in milliseconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "username": Schema.String.annotate({ "description": "Username" }), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "Bookmark comment" })), "created": Schema.String.annotate({ "description": "Bookmark creation date [ISO 8601]", "format": "date-time" }), "changed": Schema.String.annotate({ "description": "Bookmark last updated date [ISO 8601]", "format": "date-time" }), "entry": Schema.suspend((): Schema.Codec<Child> => Child).annotate({ "description": "The bookmark file" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A bookmark.", "identifier": "Bookmark" })

export type Bookmarks = { readonly "bookmark"?: globalThis.ReadonlyArray<Bookmark> } & { readonly [x: string]: Schema.Json }

export const Bookmarks = Schema.StructWithRest(Schema.Struct({ "bookmark": Schema.optionalKey(Schema.Array(Bookmark).annotate({ "description": "List of bookmark" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Bookmarks list.", "identifier": "Bookmarks" })

export type GetBookmarksSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "bookmarks": Bookmarks } & { readonly [x: string]: Schema.Json }

export const GetBookmarksSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "bookmarks": Bookmarks }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetBookmarksSuccessResponse" })

export type GetBookmarksResponse = { readonly "subsonic-response"?: GetBookmarksSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetBookmarksResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetBookmarksSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested bookmarks element on success.", "identifier": "GetBookmarksResponse" })

export type ChatMessage = { readonly "username": string, readonly "time": number, readonly "message": string } & { readonly [x: string]: Schema.Json }

export const ChatMessage = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "Username" }), "time": Schema.Number.annotate({ "description": "Time in millis since Jan 1 1970" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "message": Schema.String.annotate({ "description": "The message" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A chatMessage.", "identifier": "ChatMessage" })

export type ChatMessages = { readonly "chatMessage"?: globalThis.ReadonlyArray<ChatMessage> } & { readonly [x: string]: Schema.Json }

export const ChatMessages = Schema.StructWithRest(Schema.Struct({ "chatMessage": Schema.optionalKey(Schema.Array(ChatMessage).annotate({ "description": "List of chatMessage" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Chat messages list.", "identifier": "ChatMessages" })

export type GetChatMessagesSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "chatMessages": ChatMessages } & { readonly [x: string]: Schema.Json }

export const GetChatMessagesSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "chatMessages": ChatMessages }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetChatMessagesSuccessResponse" })

export type GetChatMessagesResponse = { readonly "subsonic-response"?: GetChatMessagesSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetChatMessagesResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetChatMessagesSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested chatMessages element on success.", "identifier": "GetChatMessagesResponse" })

export type Genre = { readonly "value": string, readonly "songCount": number, readonly "albumCount": number } & { readonly [x: string]: Schema.Json }

export const Genre = Schema.StructWithRest(Schema.Struct({ "value": Schema.String.annotate({ "description": "Genre name" }), "songCount": Schema.Number.annotate({ "description": "Genre song count" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "albumCount": Schema.Number.annotate({ "description": "Genre album count" }).check(Schema.isInt().annotate({ "expected": "an integer" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A genre.", "identifier": "Genre" })

export type Genres = { readonly "genre"?: globalThis.ReadonlyArray<Genre> } & { readonly [x: string]: Schema.Json }

export const Genres = Schema.StructWithRest(Schema.Struct({ "genre": Schema.optionalKey(Schema.Array(Genre).annotate({ "description": "List of genre" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Genres list.", "identifier": "Genres" })

export type GetGenresSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "genres": Genres } & { readonly [x: string]: Schema.Json }

export const GetGenresSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "genres": Genres }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetGenresSuccessResponse" })

export type GetGenresResponse = { readonly "subsonic-response"?: GetGenresSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetGenresResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetGenresSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested genres element on success.", "identifier": "GetGenresResponse" })

export type Index = { readonly "name": string, readonly "artist"?: globalThis.ReadonlyArray<Artist> } & { readonly [x: string]: Schema.Json }

export const Index = Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "Index name" }), "artist": Schema.optionalKey(Schema.Array(Artist).annotate({ "description": "Artist list" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "An indexed artist list.", "identifier": "Index" })

export type Indexes = { readonly "ignoredArticles": string, readonly "lastModified": number, readonly "shortcut"?: globalThis.ReadonlyArray<Artist>, readonly "child"?: globalThis.ReadonlyArray<Child>, readonly "index"?: globalThis.ReadonlyArray<Index> } & { readonly [x: string]: Schema.Json }

export const Indexes = Schema.StructWithRest(Schema.Struct({ "ignoredArticles": Schema.String.annotate({ "description": "The ignored articles" }), "lastModified": Schema.Number.annotate({ "description": "Last time the index was modified in milliseconds after January 1, 1970 UTC" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "shortcut": Schema.optionalKey(Schema.Array(Artist).annotate({ "description": "Shortcut" })), "child": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Array of children" })), "index": Schema.optionalKey(Schema.Array(Index).annotate({ "description": "Indexed artists" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Artist list.", "identifier": "Indexes" })

export type GetIndexesSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "indexes": Indexes } & { readonly [x: string]: Schema.Json }

export const GetIndexesSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "indexes": Indexes }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetIndexesSuccessResponse" })

export type GetIndexesResponse = { readonly "subsonic-response"?: GetIndexesSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetIndexesResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetIndexesSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested indexes element on success.", "identifier": "GetIndexesResponse" })

export type InternetRadioStation = { readonly "id": string, readonly "name": string, readonly "streamUrl": string, readonly "homePageUrl"?: string, readonly "coverArt"?: string } & { readonly [x: string]: Schema.Json }

export const InternetRadioStation = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The Id" }), "name": Schema.String.annotate({ "description": "The name" }), "streamUrl": Schema.String.annotate({ "description": "The streamUrl" }), "homePageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "The home page URL for the station." })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "The cover art id." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "An internetRadioStation.", "identifier": "InternetRadioStation" })

export type InternetRadioStations = { readonly "internetRadioStation"?: globalThis.ReadonlyArray<InternetRadioStation> } & { readonly [x: string]: Schema.Json }

export const InternetRadioStations = Schema.StructWithRest(Schema.Struct({ "internetRadioStation": Schema.optionalKey(Schema.Array(InternetRadioStation).annotate({ "description": "A list of internetRadioStation" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "internetRadioStations.", "identifier": "InternetRadioStations" })

export type GetInternetRadioStationsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "internetRadioStations": InternetRadioStations } & { readonly [x: string]: Schema.Json }

export const GetInternetRadioStationsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "internetRadioStations": InternetRadioStations }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetInternetRadioStationsSuccessResponse" })

export type GetInternetRadioStationsResponse = { readonly "subsonic-response"?: GetInternetRadioStationsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetInternetRadioStationsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetInternetRadioStationsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested internetRadioStations element on success.", "identifier": "GetInternetRadioStationsResponse" })

export type License = { readonly "valid": boolean, readonly "email"?: string, readonly "licenseExpires"?: string, readonly "trialExpires"?: string } & { readonly [x: string]: Schema.Json }

export const License = Schema.StructWithRest(Schema.Struct({ "valid": Schema.Boolean.annotate({ "description": "The status of the license" }), "email": Schema.optionalKey(Schema.String.annotate({ "description": "User email" })), "licenseExpires": Schema.optionalKey(Schema.String.annotate({ "description": "End of license date. [ISO 8601]", "format": "date-time" })), "trialExpires": Schema.optionalKey(Schema.String.annotate({ "description": "End of trial date. [ISO 8601]", "format": "date-time" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "getLicense result.", "identifier": "License" })

export type GetLicenseSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "license": License } & { readonly [x: string]: Schema.Json }

export const GetLicenseSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "license": License }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetLicenseSuccessResponse" })

export type GetLicenseResponse = { readonly "subsonic-response"?: GetLicenseSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetLicenseResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetLicenseSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested license element on success.", "identifier": "GetLicenseResponse" })

export type Lyrics = { readonly "value": string, readonly "artist"?: string, readonly "title"?: string } & { readonly [x: string]: Schema.Json }

export const Lyrics = Schema.StructWithRest(Schema.Struct({ "value": Schema.String.annotate({ "description": "The lyrics" }), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name" })), "title": Schema.optionalKey(Schema.String.annotate({ "description": "The song title" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Lyrics.", "identifier": "Lyrics" })

export type GetLyricsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "lyrics": Lyrics } & { readonly [x: string]: Schema.Json }

export const GetLyricsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "lyrics": Lyrics }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetLyricsSuccessResponse" })

export type GetLyricsResponse = { readonly "subsonic-response"?: GetLyricsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetLyricsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetLyricsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested lyrics element on success.", "identifier": "GetLyricsResponse" })

export type Line = { readonly "value": string, readonly "start"?: number, readonly "end"?: number } & { readonly [x: string]: Schema.Json }

export const Line = Schema.StructWithRest(Schema.Struct({ "value": Schema.String.annotate({ "description": "The actual text of this line" }), "start": Schema.optionalKey(Schema.Number.annotate({ "description": "The start time of the lyrics, relative to the start time of the track, in milliseconds. If this is not part of synced lyrics, start __must__ be omitted" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "end": Schema.optionalKey(Schema.Number.annotate({ "description": "The optional exact end time of the lyrics on the same track-relative millisecond timeline as start. It is only returned for songLyrics version 2 enhanced responses. When present, start must also be present and end must be greater than or equal to start. Servers must not derive end from the next line's start. If this is not part of synced lyrics, end must be omitted" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "One line of a song lyric", "identifier": "Line" })

export type Agent = { readonly "id": string, readonly "role": "main" | "voice" | "bg" | "group", readonly "name"?: string } & { readonly [x: string]: Schema.Json }

export const Agent = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "Opaque identifier for this agent. The value is only meaningful within the parent structuredLyrics entry and must be unique within that entry" }), "role": Schema.Literals(["main", "voice", "bg", "group"]).annotate({ "description": "Semantic vocal-layer classification for cueLines that reference this agent. One of: main (lead/default vocal layer), voice (additional explicit individual voice part), bg (background vocals), group (group/chorus vocals). When a structuredLyrics entry uses agents for cue-attributed lyrics, it must define exactly one main agent" }), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Optional human-readable label for this agent, such as a singer or character name from the source metadata" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Reusable metadata for a vocal agent within a structuredLyrics entry", "identifier": "Agent" })

export type Cue = { readonly "start": number, readonly "end"?: number, readonly "byteStart": number, readonly "byteEnd": number, readonly "value": string } & { readonly [x: string]: Schema.Json }

export const Cue = Schema.StructWithRest(Schema.Struct({ "start": Schema.Number.annotate({ "description": "Start time in milliseconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "end": Schema.optionalKey(Schema.Number.annotate({ "description": "End time in milliseconds. Within a cueLine, end must be either present on all cues or none. When the source provides partial end times, servers must fill missing values (e.g., using the next cue's start, or the cueLine's end for the final cue). When no cues have end times (e.g., Enhanced LRC with start-only timing), end is omitted from all cues. This is a documented contract rule; this schema does not enforce the all-or-none shape structurally" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "byteStart": Schema.Number.annotate({ "description": "Required zero-based inclusive UTF-8 byte offset into the parent cueLine.value where this cue begins. The parent cueLine must include value, and the offsets must be calculated against the final cueLine.value with no normalization step" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "byteEnd": Schema.Number.annotate({ "description": "Required zero-based inclusive UTF-8 byte offset into the parent cueLine.value where this cue ends. byteStart must be less than or equal to byteEnd, the parent cueLine must include value, and the offsets must be calculated against the final cueLine.value with no normalization step. This schema does not enforce the cross-field ordering constraint structurally" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "value": Schema.String.annotate({ "description": "The text of this word or syllable" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A word or syllable cue within a cueLine", "identifier": "Cue" })

export type CueLine = { readonly "index": number, readonly "start"?: number, readonly "end"?: number, readonly "value": string, readonly "agentId"?: string, readonly "cue": globalThis.ReadonlyArray<Cue> } & { readonly [x: string]: Schema.Json }

export const CueLine = Schema.StructWithRest(Schema.Struct({ "index": Schema.Number.annotate({ "description": "Zero-based index into the parent line array this cueLine corresponds to" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "start": Schema.optionalKey(Schema.Number.annotate({ "description": "Start time in milliseconds (may differ from the parent line if cues are more precise)" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "end": Schema.optionalKey(Schema.Number.annotate({ "description": "End time in milliseconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "value": Schema.String.annotate({ "description": "Required full text for this cueLine. When agent attribution splits one parent line into multiple cueLines, this is the text for that cueLine's agent/layer, not necessarily the parent line's combined text. Nested cue byteStart and byteEnd offsets are always calculated against this exact final UTF-8 string" }), "agentId": Schema.optionalKey(Schema.String.annotate({ "description": "Opaque identifier referencing an agent in the same structuredLyrics entry. If the parent structuredLyrics entry includes agents, every cueLine in that entry must include agentId, and the value must match exactly one agents[].id in that entry. If the parent entry does not include agents, cueLines must not include agentId. When multiple cueLines share the same index, the cueLine whose referenced agent has role main must come first" })), "cue": Schema.Array(Cue).annotate({ "description": "Ordered list of word/syllable cues. Every cue includes required byteStart and byteEnd offsets into value" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Word/syllable-level timing data for a lyrics line or agent layer", "identifier": "CueLine" })

export type StructuredLyrics = { readonly "lang": string, readonly "synced": boolean, readonly "line": globalThis.ReadonlyArray<Line>, readonly "displayArtist"?: string, readonly "displayTitle"?: string, readonly "offset"?: number, readonly "kind"?: "main" | "translation" | "pronunciation", readonly "agents"?: globalThis.ReadonlyArray<Agent>, readonly "cueLine"?: globalThis.ReadonlyArray<CueLine> } & { readonly [x: string]: Schema.Json }

export const StructuredLyrics = Schema.StructWithRest(Schema.Struct({ "lang": Schema.String.annotate({ "description": "The lyrics language (ideally ISO 639). If the language is unknown (e.g. lrc file), the server must return `und` (ISO standard) or `xxx` (common value for taggers). Ideally, the server will return lang as an ISO 639 (2/3) code. However, tagged files and external lyrics can come with any value as a potential language code, so clients should take care when displaying lang.\n\nFurthermore, there is special behavior for the value xxx. While not an ISO code, it is commonly used by taggers and other parsing software. Clients should treat xxx as not having a specified language (equivalent to the und code)." }), "synced": Schema.Boolean.annotate({ "description": "True if the lyrics are synced, false otherwise" }), "line": Schema.Array(Line).annotate({ "description": "The actual lyrics. Ordered by start time (synced) or appearance order (unsynced)" }), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name to display. This could be the localized name, or any other value" })), "displayTitle": Schema.optionalKey(Schema.String.annotate({ "description": "The title to display. This could be the song title (localized), or any other value" })), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "The offset to apply to all lyrics, in milliseconds. Positive means lyrics appear sooner, negative means later. If not included, the offset must be assumed to be 0" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "kind": Schema.optionalKey(Schema.Literals(["main", "translation", "pronunciation"]).annotate({ "description": "The primary lyric-layer classification for this structuredLyrics entry. One of: main (primary vocals for this entry, default if omitted), translation (a translation of another lyric layer into another language), pronunciation (a phonetic/romanized rendering, e.g. romaji for Japanese, pinyin for Chinese). Tracks are independent across kind values; clients should not assume 1:1 line or cue alignment between entries. Only returned when enhanced=true" })), "agents": Schema.optionalKey(Schema.Array(Agent).annotate({ "description": "Reusable per-track attribution metadata for cueLine entries. When present, agents must contain at least one entry, and each agents[].id must be unique within this structuredLyrics entry. Agents are optional for simple unattributed single-layer lyrics. When a structuredLyrics entry represents multiple vocal agents or layers, it must include agents; a single-agent attributed or default entry may also include agents, and if it does, exactly one agent must use role main. Agents should not be emitted without cueLine data" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" }))), "cueLine": Schema.optionalKey(Schema.Array(CueLine).annotate({ "description": "Word/syllable-level timing data. Each cueLine corresponds to a line in this structuredLyrics entry by its index field. Every cueLine includes value, and every cue includes byteStart and byteEnd offsets into that exact string. When agents split one parent line into multiple cueLines, each cueLine.value is the renderable text for that agent/layer, not necessarily the parent line's combined text. If agents is present, every cueLine in the entry must include agentId, and each agentId must match exactly one agents[].id in that entry. If agents is absent, cueLines must not include agentId. Only returned when enhanced=true and synced is true" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Structured lyrics", "identifier": "StructuredLyrics" })

export type LyricsList = { readonly "structuredLyrics"?: globalThis.ReadonlyArray<StructuredLyrics> } & { readonly [x: string]: Schema.Json }

export const LyricsList = Schema.StructWithRest(Schema.Struct({ "structuredLyrics": Schema.optionalKey(Schema.Array(StructuredLyrics).annotate({ "description": "Structured lyrics. There can be multiple lyrics of the same type with the same language" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "List of structured lyrics", "identifier": "LyricsList" })

export type GetLyricsBySongIdSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "lyricsList": LyricsList } & { readonly [x: string]: Schema.Json }

export const GetLyricsBySongIdSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "lyricsList": LyricsList }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetLyricsBySongIdSuccessResponse" })

export type GetLyricsBySongIdResponse = { readonly "subsonic-response"?: GetLyricsBySongIdSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetLyricsBySongIdResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetLyricsBySongIdSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested lyricsList", "identifier": "GetLyricsBySongIdResponse" })

export type Directory = { readonly "id": string, readonly "parent"?: string, readonly "name": string, readonly "starred"?: string, readonly "userRating"?: number, readonly "averageRating"?: number, readonly "playCount"?: number, readonly "child"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const Directory = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id" }), "parent": Schema.optionalKey(Schema.String.annotate({ "description": "Parent item" })), "name": Schema.String.annotate({ "description": "The directory name" }), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Starred date [ISO 8601]", "format": "date-time" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "averageRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The average rating [1-5]" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The play count" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "child": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The directory content" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Directory.", "identifier": "Directory" })

export type GetMusicDirectorySuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "directory": Directory } & { readonly [x: string]: Schema.Json }

export const GetMusicDirectorySuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "directory": Directory }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetMusicDirectorySuccessResponse" })

export type GetMusicDirectoryResponse = { readonly "subsonic-response"?: GetMusicDirectorySuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetMusicDirectoryResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetMusicDirectorySuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested directory element on success.", "identifier": "GetMusicDirectoryResponse" })

export type MusicFolder = { readonly "id": number, readonly "name"?: string } & { readonly [x: string]: Schema.Json }

export const MusicFolder = Schema.StructWithRest(Schema.Struct({ "id": Schema.Number.annotate({ "description": "The id" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "The folder name" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "MusicFolder.", "identifier": "MusicFolder" })

export type MusicFolders = { readonly "musicFolder"?: globalThis.ReadonlyArray<MusicFolder> } & { readonly [x: string]: Schema.Json }

export const MusicFolders = Schema.StructWithRest(Schema.Struct({ "musicFolder": Schema.optionalKey(Schema.Array(MusicFolder).annotate({ "description": "The folders" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "MusicFolders.", "identifier": "MusicFolders" })

export type GetMusicFoldersSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "musicFolders": MusicFolders } & { readonly [x: string]: Schema.Json }

export const GetMusicFoldersSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "musicFolders": MusicFolders }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetMusicFoldersSuccessResponse" })

export type GetMusicFoldersResponse = { readonly "subsonic-response"?: GetMusicFoldersSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetMusicFoldersResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetMusicFoldersSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested musicFolders element on success.", "identifier": "GetMusicFoldersResponse" })

export type PodcastStatus = "new" | "downloading" | "completed" | "error" | "deleted" | "skipped"

export const PodcastStatus = Schema.Literals(["new", "downloading", "completed", "error", "deleted", "skipped"]).annotate({ "description": "An enumeration of possible podcast statuses", "identifier": "PodcastStatus" })

export type PodcastEpisode = { readonly "id": string, readonly "parent"?: string, readonly "isDir": boolean, readonly "title": string, readonly "album"?: string, readonly "artist"?: string, readonly "track"?: number, readonly "year"?: number, readonly "genre"?: string, readonly "coverArt"?: string, readonly "size"?: number, readonly "contentType"?: string, readonly "suffix"?: string, readonly "transcodedContentType"?: string, readonly "transcodedSuffix"?: string, readonly "duration"?: number, readonly "bitRate"?: number, readonly "bitDepth"?: number, readonly "samplingRate"?: number, readonly "channelCount"?: number, readonly "path"?: string, readonly "isVideo"?: boolean, readonly "userRating"?: number, readonly "averageRating"?: number, readonly "playCount"?: number, readonly "discNumber"?: number, readonly "created"?: string, readonly "starred"?: string, readonly "albumId"?: string, readonly "artistId"?: string, readonly "type"?: GenericMediaType, readonly "mediaType"?: MediaType, readonly "bookmarkPosition"?: number, readonly "originalWidth"?: number, readonly "originalHeight"?: number, readonly "played"?: string, readonly "bpm"?: number, readonly "comment"?: string, readonly "sortName"?: string, readonly "musicBrainzId"?: string, readonly "isrc"?: globalThis.ReadonlyArray<string>, readonly "genres"?: globalThis.ReadonlyArray<ItemGenre>, readonly "artists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayArtist"?: string, readonly "albumArtists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayAlbumArtist"?: string, readonly "contributors"?: globalThis.ReadonlyArray<Contributor>, readonly "displayComposer"?: string, readonly "moods"?: globalThis.ReadonlyArray<string>, readonly "replayGain"?: ReplayGain, readonly "explicitStatus"?: ExplicitStatus, readonly "works"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "musicBrainzId"?: string } & { readonly [x: string]: Schema.Json }>, readonly "movements"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "number"?: number, readonly "count"?: number } & { readonly [x: string]: Schema.Json }>, readonly "groupings"?: globalThis.ReadonlyArray<string>, readonly "streamId"?: string, readonly "channelId": string, readonly "description"?: string, readonly "status": PodcastStatus, readonly "publishDate"?: string } & { readonly [x: string]: Schema.Json }

export const PodcastEpisode = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the media." }), "parent": Schema.optionalKey(Schema.String.annotate({ "description": "The id of the parent (folder/album)" })), "isDir": Schema.Boolean.annotate({ "description": "The media is a directory" }), "title": Schema.String.annotate({ "description": "The media name." }), "album": Schema.optionalKey(Schema.String.annotate({ "description": "The album name." })), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name." })), "track": Schema.optionalKey(Schema.Number.annotate({ "description": "The track number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The media year." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "The media genre" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "The coverArt id." })), "size": Schema.optionalKey(Schema.Number.annotate({ "description": "A file size of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "contentType": Schema.optionalKey(Schema.String.annotate({ "description": "The mimeType of the media." })), "suffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the media." })), "transcodedContentType": Schema.optionalKey(Schema.String.annotate({ "description": "The transcoded mediaType if transcoding should happen." })), "transcodedSuffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the transcoded media." })), "duration": Schema.optionalKey(Schema.Number.annotate({ "description": "The duration of the media in seconds." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The bitrate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitDepth": Schema.optionalKey(Schema.Number.annotate({ "description": "The bit depth of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "samplingRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The sampling rate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "channelCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The number of channels of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "path": Schema.optionalKey(Schema.String.annotate({ "description": "The full path of the media." })), "isVideo": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Media is a video" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating of the media [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "averageRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The average rating of the media [1.0-5.0]" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The play count." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "discNumber": Schema.optionalKey(Schema.Number.annotate({ "description": "The disc number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "created": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was created. [ISO 8601]", "format": "date-time" })), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was starred. [ISO 8601]", "format": "date-time" })), "albumId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding album id" })), "artistId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding artist id" })), "type": Schema.optionalKey(GenericMediaType), "mediaType": Schema.optionalKey(MediaType), "bookmarkPosition": Schema.optionalKey(Schema.Number.annotate({ "description": "The bookmark position in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalWidth": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Width" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalHeight": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Height" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "played": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was last played. [ISO 8601]", "format": "date-time" })), "bpm": Schema.optionalKey(Schema.Number.annotate({ "description": "The BPM of the song." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "The comment tag of the song." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The song sort name." })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The track MusicBrainzID." })), "isrc": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The track ISRC(s).", "examples": [["USSM18300073", "DELV42300297"]] })), "genres": Schema.optionalKey(Schema.Array(ItemGenre).annotate({ "description": "The list of all genres of the song." })), "artists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all song artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display artist." })), "albumArtists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all album artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayAlbumArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display album artist." })), "contributors": Schema.optionalKey(Schema.Array(Contributor).annotate({ "description": "The list of all contributor artists of the song." })), "displayComposer": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display composer." })), "moods": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all moods of the song." })), "replayGain": Schema.optionalKey(Schema.suspend((): Schema.Codec<ReplayGain> => ReplayGain).annotate({ "description": "The replay gain data of the song." })), "explicitStatus": Schema.optionalKey(ExplicitStatus), "works": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The work name." }), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The MusicBrainz Work ID." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A work associated with a song." })).annotate({ "description": "The list of works associated with the song." })), "movements": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The movement name." }), "number": Schema.optionalKey(Schema.Number.annotate({ "description": "The movement number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The total number of movements." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A movement associated with a song." })).annotate({ "description": "The list of movements associated with the song." })), "groupings": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of groupings associated with the song." })), "streamId": Schema.optionalKey(Schema.String.annotate({ "description": "ID used for streaming podcast" })), "channelId": Schema.String.annotate({ "description": "TID of the podcast channel" }), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Episode description" })), "status": PodcastStatus, "publishDate": Schema.optionalKey(Schema.String.annotate({ "description": "Date the episode was published [ISO 8601]", "format": "date-time" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A podcast episode.", "identifier": "PodcastEpisode" })

export type NewestPodcasts = { readonly "episode"?: globalThis.ReadonlyArray<PodcastEpisode> } & { readonly [x: string]: Schema.Json }

export const NewestPodcasts = Schema.StructWithRest(Schema.Struct({ "episode": Schema.optionalKey(Schema.Array(PodcastEpisode)) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "NewestPodcasts.", "identifier": "NewestPodcasts" })

export type GetNewestPodcastsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "newestPodcasts": NewestPodcasts } & { readonly [x: string]: Schema.Json }

export const GetNewestPodcastsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "newestPodcasts": NewestPodcasts }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetNewestPodcastsSuccessResponse" })

export type GetNewestPodcastsResponse = { readonly "subsonic-response"?: GetNewestPodcastsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetNewestPodcastsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetNewestPodcastsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `newestPodcasts` element on success.", "identifier": "GetNewestPodcastsResponse" })

export type NowPlayingEntry = { readonly "id": string, readonly "parent"?: string, readonly "isDir": boolean, readonly "title": string, readonly "album"?: string, readonly "artist"?: string, readonly "track"?: number, readonly "year"?: number, readonly "genre"?: string, readonly "coverArt"?: string, readonly "size"?: number, readonly "contentType"?: string, readonly "suffix"?: string, readonly "transcodedContentType"?: string, readonly "transcodedSuffix"?: string, readonly "duration"?: number, readonly "bitRate"?: number, readonly "bitDepth"?: number, readonly "samplingRate"?: number, readonly "channelCount"?: number, readonly "path"?: string, readonly "isVideo"?: boolean, readonly "userRating"?: number, readonly "averageRating"?: number, readonly "playCount"?: number, readonly "discNumber"?: number, readonly "created"?: string, readonly "starred"?: string, readonly "albumId"?: string, readonly "artistId"?: string, readonly "type"?: GenericMediaType, readonly "mediaType"?: MediaType, readonly "bookmarkPosition"?: number, readonly "originalWidth"?: number, readonly "originalHeight"?: number, readonly "played"?: string, readonly "bpm"?: number, readonly "comment"?: string, readonly "sortName"?: string, readonly "musicBrainzId"?: string, readonly "isrc"?: globalThis.ReadonlyArray<string>, readonly "genres"?: globalThis.ReadonlyArray<ItemGenre>, readonly "artists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayArtist"?: string, readonly "albumArtists"?: globalThis.ReadonlyArray<ArtistID3>, readonly "displayAlbumArtist"?: string, readonly "contributors"?: globalThis.ReadonlyArray<Contributor>, readonly "displayComposer"?: string, readonly "moods"?: globalThis.ReadonlyArray<string>, readonly "replayGain"?: ReplayGain, readonly "explicitStatus"?: ExplicitStatus, readonly "works"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "musicBrainzId"?: string } & { readonly [x: string]: Schema.Json }>, readonly "movements"?: globalThis.ReadonlyArray<{ readonly "name": string, readonly "number"?: number, readonly "count"?: number } & { readonly [x: string]: Schema.Json }>, readonly "groupings"?: globalThis.ReadonlyArray<string>, readonly "username": string, readonly "minutesAgo": number, readonly "playerId": number, readonly "playerName"?: string, readonly "state"?: "starting" | "playing" | "paused" | "stopped", readonly "positionMs"?: number, readonly "playbackRate"?: number } & { readonly [x: string]: Schema.Json }

export const NowPlayingEntry = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The id of the media." }), "parent": Schema.optionalKey(Schema.String.annotate({ "description": "The id of the parent (folder/album)" })), "isDir": Schema.Boolean.annotate({ "description": "The media is a directory" }), "title": Schema.String.annotate({ "description": "The media name." }), "album": Schema.optionalKey(Schema.String.annotate({ "description": "The album name." })), "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name." })), "track": Schema.optionalKey(Schema.Number.annotate({ "description": "The track number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "year": Schema.optionalKey(Schema.Number.annotate({ "description": "The media year." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "The media genre" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "The coverArt id." })), "size": Schema.optionalKey(Schema.Number.annotate({ "description": "A file size of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "contentType": Schema.optionalKey(Schema.String.annotate({ "description": "The mimeType of the media." })), "suffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the media." })), "transcodedContentType": Schema.optionalKey(Schema.String.annotate({ "description": "The transcoded mediaType if transcoding should happen." })), "transcodedSuffix": Schema.optionalKey(Schema.String.annotate({ "description": "The file suffix of the transcoded media." })), "duration": Schema.optionalKey(Schema.Number.annotate({ "description": "The duration of the media in seconds." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The bitrate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "bitDepth": Schema.optionalKey(Schema.Number.annotate({ "description": "The bit depth of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "samplingRate": Schema.optionalKey(Schema.Number.annotate({ "description": "The sampling rate of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "channelCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The number of channels of the media." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "path": Schema.optionalKey(Schema.String.annotate({ "description": "The full path of the media." })), "isVideo": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Media is a video" })), "userRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The user rating of the media [1-5]" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "averageRating": Schema.optionalKey(Schema.Number.annotate({ "description": "The average rating of the media [1.0-5.0]" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" }))), "playCount": Schema.optionalKey(Schema.Number.annotate({ "description": "The play count." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "discNumber": Schema.optionalKey(Schema.Number.annotate({ "description": "The disc number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "created": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was created. [ISO 8601]", "format": "date-time" })), "starred": Schema.optionalKey(Schema.String.annotate({ "description": "Date the media was starred. [ISO 8601]", "format": "date-time" })), "albumId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding album id" })), "artistId": Schema.optionalKey(Schema.String.annotate({ "description": "The corresponding artist id" })), "type": Schema.optionalKey(GenericMediaType), "mediaType": Schema.optionalKey(MediaType), "bookmarkPosition": Schema.optionalKey(Schema.Number.annotate({ "description": "The bookmark position in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalWidth": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Width" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "originalHeight": Schema.optionalKey(Schema.Number.annotate({ "description": "The video original Height" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "played": Schema.optionalKey(Schema.String.annotate({ "description": "Date the album was last played. [ISO 8601]", "format": "date-time" })), "bpm": Schema.optionalKey(Schema.Number.annotate({ "description": "The BPM of the song." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "The comment tag of the song." })), "sortName": Schema.optionalKey(Schema.String.annotate({ "description": "The song sort name." })), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The track MusicBrainzID." })), "isrc": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The track ISRC(s).", "examples": [["USSM18300073", "DELV42300297"]] })), "genres": Schema.optionalKey(Schema.Array(ItemGenre).annotate({ "description": "The list of all genres of the song." })), "artists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all song artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display artist." })), "albumArtists": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "The list of all album artists of the song. (Note: Only the required `ArtistID3` fields should be returned by default)" })), "displayAlbumArtist": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display album artist." })), "contributors": Schema.optionalKey(Schema.Array(Contributor).annotate({ "description": "The list of all contributor artists of the song." })), "displayComposer": Schema.optionalKey(Schema.String.annotate({ "description": "The single value display composer." })), "moods": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of all moods of the song." })), "replayGain": Schema.optionalKey(Schema.suspend((): Schema.Codec<ReplayGain> => ReplayGain).annotate({ "description": "The replay gain data of the song." })), "explicitStatus": Schema.optionalKey(ExplicitStatus), "works": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The work name." }), "musicBrainzId": Schema.optionalKey(Schema.String.annotate({ "description": "The MusicBrainz Work ID." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A work associated with a song." })).annotate({ "description": "The list of works associated with the song." })), "movements": Schema.optionalKey(Schema.Array(Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The movement name." }), "number": Schema.optionalKey(Schema.Number.annotate({ "description": "The movement number." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The total number of movements." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A movement associated with a song." })).annotate({ "description": "The list of movements associated with the song." })), "groupings": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The list of groupings associated with the song." })), "username": Schema.String.annotate({ "description": "The username" }), "minutesAgo": Schema.Number.annotate({ "description": "Last update" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playerId": Schema.Number.annotate({ "description": "Player Id" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playerName": Schema.optionalKey(Schema.String.annotate({ "description": "Player name" })), "state": Schema.optionalKey(Schema.Literals(["starting", "playing", "paused", "stopped"]).annotate({ "description": "Playback state." })), "positionMs": Schema.optionalKey(Schema.Number.annotate({ "description": "Current playback position in milliseconds (Calculated by the server from the last playbackReport call received)" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "playbackRate": Schema.optionalKey(Schema.Number.annotate({ "description": "Playback speed multiplier", "format": "float" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "NowPlayingEntry.", "identifier": "NowPlayingEntry" })

export type NowPlaying = { readonly "entry": globalThis.ReadonlyArray<NowPlayingEntry> } & { readonly [x: string]: Schema.Json }

export const NowPlaying = Schema.StructWithRest(Schema.Struct({ "entry": Schema.Array(NowPlayingEntry).annotate({ "description": "The now playing entries" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "nowPlaying.", "identifier": "NowPlaying" })

export type GetNowPlayingSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "nowPlaying": NowPlaying } & { readonly [x: string]: Schema.Json }

export const GetNowPlayingSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "nowPlaying": NowPlaying }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetNowPlayingSuccessResponse" })

export type GetNowPlayingResponse = { readonly "subsonic-response"?: GetNowPlayingSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetNowPlayingResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetNowPlayingSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `nowPlaying` element on success.", "identifier": "GetNowPlayingResponse" })

export type OpenSubsonicExtension = { readonly "name": string, readonly "versions": globalThis.ReadonlyArray<number> } & { readonly [x: string]: Schema.Json }

export const OpenSubsonicExtension = Schema.StructWithRest(Schema.Struct({ "name": Schema.String.annotate({ "description": "The name of the extension." }), "versions": Schema.Array(Schema.Int).annotate({ "description": "The list of supported versions of the this extension." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A supported OpenSubsonic API extension.", "identifier": "OpenSubsonicExtension" })

export type GetOpenSubsonicExtensionsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "openSubsonicExtensions": globalThis.ReadonlyArray<OpenSubsonicExtension> } & { readonly [x: string]: Schema.Json }

export const GetOpenSubsonicExtensionsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "openSubsonicExtensions": Schema.Array(OpenSubsonicExtension) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetOpenSubsonicExtensionsSuccessResponse" })

export type GetOpenSubsonicExtensionsResponse = { readonly "subsonic-response"?: GetOpenSubsonicExtensionsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetOpenSubsonicExtensionsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetOpenSubsonicExtensionsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `openSubsonicExtensions` element on success.", "identifier": "GetOpenSubsonicExtensionsResponse" })

export type GetPlaylistSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "playlist": PlaylistWithSongs } & { readonly [x: string]: Schema.Json }

export const GetPlaylistSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "playlist": PlaylistWithSongs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPlaylistSuccessResponse" })

export type GetPlaylistResponse = { readonly "subsonic-response"?: GetPlaylistSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPlaylistResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPlaylistSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested playlist element on success.", "identifier": "GetPlaylistResponse" })

export type Playlist = { readonly "id": string, readonly "name": string, readonly "comment"?: string, readonly "owner"?: string, readonly "public"?: boolean, readonly "songCount": number, readonly "duration": number, readonly "created": string, readonly "changed": string, readonly "coverArt"?: string, readonly "allowedUser"?: globalThis.ReadonlyArray<string>, readonly "readonly"?: boolean, readonly "validUntil"?: string } & { readonly [x: string]: Schema.Json }

export const Playlist = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "Id of the playlist" }), "name": Schema.String.annotate({ "description": "Name of the playlist" }), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "A comment" })), "owner": Schema.optionalKey(Schema.String.annotate({ "description": "Owner of the playlist" })), "public": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Is the playlist public" })), "songCount": Schema.Number.annotate({ "description": "number of songs" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "duration": Schema.Number.annotate({ "description": "Playlist duration in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "created": Schema.String.annotate({ "description": "Creation date [ISO 8601]", "format": "date-time" }), "changed": Schema.String.annotate({ "description": "Last changed date [ISO 8601]", "format": "date-time" }), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "A cover Art Id" })), "allowedUser": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "A list of allowed usernames" })), "readonly": Schema.optionalKey(Schema.Boolean.annotate({ "description": "[OS] If true the playlist cannot be edited by the current user" })), "validUntil": Schema.optionalKey(Schema.String.annotate({ "description": "[OS] Date the playlist contents are considered valid until [ISO 8601]. Empty or absent means no caching guarantee.", "format": "date-time" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Playlist.", "identifier": "Playlist" })

export type Playlists = { readonly "playlist"?: globalThis.ReadonlyArray<Playlist> } & { readonly [x: string]: Schema.Json }

export const Playlists = Schema.StructWithRest(Schema.Struct({ "playlist": Schema.optionalKey(Schema.Array(Playlist).annotate({ "description": "The playlists" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Playlists.", "identifier": "Playlists" })

export type GetPlaylistsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "playlists": Playlists } & { readonly [x: string]: Schema.Json }

export const GetPlaylistsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "playlists": Playlists }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPlaylistsSuccessResponse" })

export type GetPlaylistsResponse = { readonly "subsonic-response"?: GetPlaylistsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPlaylistsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPlaylistsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `playlists` element on success.", "identifier": "GetPlaylistsResponse" })

export type PlayQueue = { readonly "current"?: string, readonly "position"?: number, readonly "username": string, readonly "changed": string, readonly "changedBy": string, readonly "entry"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const PlayQueue = Schema.StructWithRest(Schema.Struct({ "current": Schema.optionalKey(Schema.String.annotate({ "description": "ID of currently playing track. This will be provided if one or more entries exists" })), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "Position in milliseconds of currently playing track. If not provided, treat this value as 0" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "username": Schema.String.annotate({ "description": "The user this queue belongs to" }), "changed": Schema.String.annotate({ "description": "Date modified [ISO 8601]", "format": "date-time" }), "changedBy": Schema.String.annotate({ "description": "Name of client app" }), "entry": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The list of songs in the queue" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "NowPlayingEntry.", "identifier": "PlayQueue" })

export type GetPlayQueueSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "playQueue": PlayQueue } & { readonly [x: string]: Schema.Json }

export const GetPlayQueueSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "playQueue": PlayQueue }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPlayQueueSuccessResponse" })

export type GetPlayQueueResponse = { readonly "subsonic-response"?: GetPlayQueueSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPlayQueueResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPlayQueueSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `playQueue` element on success.", "identifier": "GetPlayQueueResponse" })

export type PlayQueueByIndex = { readonly "currentIndex"?: number, readonly "position"?: number, readonly "username": string, readonly "changed": string, readonly "changedBy": string, readonly "entry"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const PlayQueueByIndex = Schema.StructWithRest(Schema.Struct({ "currentIndex": Schema.optionalKey(Schema.Number.annotate({ "description": "Index of currently playing track.  This must be provided if one or more entries exists" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "Position in milliseconds of currently playing track. If not provided, treat this value as 0" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "username": Schema.String.annotate({ "description": "The user this queue belongs to" }), "changed": Schema.String.annotate({ "description": "Date modified [ISO 8601]", "format": "date-time" }), "changedBy": Schema.String.annotate({ "description": "Name of client app" }), "entry": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The list of songs in the queue" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "NowPlayingEntry with queue index.", "identifier": "PlayQueueByIndex" })

export type GetPlayQueueByIndexSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "playQueueByIndex": PlayQueueByIndex } & { readonly [x: string]: Schema.Json }

export const GetPlayQueueByIndexSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "playQueueByIndex": PlayQueueByIndex }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPlayQueueByIndexSuccessResponse" })

export type GetPlayQueueByIndexResponse = { readonly "subsonic-response"?: GetPlayQueueByIndexSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPlayQueueByIndexResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPlayQueueByIndexSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `PlayQueueByIndex` element on success.", "identifier": "GetPlayQueueByIndexResponse" })

export type DirectPlayProfile = { readonly "containers": globalThis.ReadonlyArray<string>, readonly "audioCodecs": globalThis.ReadonlyArray<string>, readonly "protocols": globalThis.ReadonlyArray<"http" | "hls">, readonly "maxAudioChannels"?: number } & { readonly [x: string]: Schema.Json }

export const DirectPlayProfile = Schema.StructWithRest(Schema.Struct({ "containers": Schema.Array(Schema.String.annotate({ "examples": ["mp4"] })).annotate({ "description": "The list of supported containers. An empty array means any containers." }), "audioCodecs": Schema.Array(Schema.String.annotate({ "examples": ["flac"] })).annotate({ "description": "The list of supported codecs. An empty array means any codecs." }), "protocols": Schema.Array(Schema.Literals(["http", "hls"]).annotate({ "examples": ["http"] })).annotate({ "description": "The list of supported protocols. An empty array means any protocols." }), "maxAudioChannels": Schema.optionalKey(Schema.Int) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "DirectPlayProfile", "identifier": "DirectPlayProfile" })

export type TranscodingProfile = { readonly "container": string, readonly "audioCodec": string, readonly "protocol": "http" | "hls", readonly "maxAudioChannels"?: number } & { readonly [x: string]: Schema.Json }

export const TranscodingProfile = Schema.StructWithRest(Schema.Struct({ "container": Schema.String, "audioCodec": Schema.String, "protocol": Schema.Literals(["http", "hls"]), "maxAudioChannels": Schema.optionalKey(Schema.Int) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "TranscodingProfile", "identifier": "TranscodingProfile" })

export type Limitation = { readonly "name": "audioChannels" | "audioBitrate" | "audioProfile" | "audioSamplerate" | "audioBitdepth", readonly "comparison": "Equals" | "NotEquals" | "LessThanEqual" | "GreaterThanEqual", readonly "values": globalThis.ReadonlyArray<string>, readonly "required": boolean } & { readonly [x: string]: Schema.Json }

export const Limitation = Schema.StructWithRest(Schema.Struct({ "name": Schema.Literals(["audioChannels", "audioBitrate", "audioProfile", "audioSamplerate", "audioBitdepth"]).annotate({ "description": "The name of the limitation." }), "comparison": Schema.Literals(["Equals", "NotEquals", "LessThanEqual", "GreaterThanEqual"]).annotate({ "description": "The comparison operator." }), "values": Schema.Array(Schema.String.annotate({ "examples": ["44100"] })).annotate({ "description": "The values to compare against. For LessThanEqual and GreaterThanEqual only the first value will be used." }), "required": Schema.Boolean.annotate({ "description": "Whether this limitation is required." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "Limitation", "identifier": "Limitation" })

export type CodecProfile = { readonly "type": "AudioCodec", readonly "name": string, readonly "limitations"?: globalThis.ReadonlyArray<Limitation> } & { readonly [x: string]: Schema.Json }

export const CodecProfile = Schema.StructWithRest(Schema.Struct({ "type": Schema.Literal("AudioCodec"), "name": Schema.String, "limitations": Schema.optionalKey(Schema.Array(Limitation)) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "CodecProfile", "identifier": "CodecProfile" })

export type ClientInfo = { readonly "name": string, readonly "platform": string, readonly "maxAudioBitrate"?: number, readonly "maxTranscodingAudioBitrate"?: number, readonly "directPlayProfiles"?: globalThis.ReadonlyArray<DirectPlayProfile>, readonly "transcodingProfiles"?: globalThis.ReadonlyArray<TranscodingProfile>, readonly "codecProfiles"?: globalThis.ReadonlyArray<CodecProfile> } & { readonly [x: string]: Schema.Json }

export const ClientInfo = Schema.StructWithRest(Schema.Struct({ "name": Schema.String, "platform": Schema.String, "maxAudioBitrate": Schema.optionalKey(Schema.Int), "maxTranscodingAudioBitrate": Schema.optionalKey(Schema.Int), "directPlayProfiles": Schema.optionalKey(Schema.Array(DirectPlayProfile)), "transcodingProfiles": Schema.optionalKey(Schema.Array(TranscodingProfile)), "codecProfiles": Schema.optionalKey(Schema.Array(CodecProfile)) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "ClientInfo", "identifier": "ClientInfo" })

export type StreamDetails = { readonly "protocol": "http" | "hls", readonly "container": string, readonly "codec": string, readonly "audioChannels"?: number, readonly "audioBitrate"?: number, readonly "audioProfile"?: string, readonly "audioSamplerate"?: number, readonly "audioBitdepth"?: number } & { readonly [x: string]: Schema.Json }

export const StreamDetails = Schema.StructWithRest(Schema.Struct({ "protocol": Schema.Literals(["http", "hls"]), "container": Schema.String, "codec": Schema.String, "audioChannels": Schema.optionalKey(Schema.Int), "audioBitrate": Schema.optionalKey(Schema.Int), "audioProfile": Schema.optionalKey(Schema.String), "audioSamplerate": Schema.optionalKey(Schema.Int), "audioBitdepth": Schema.optionalKey(Schema.Int) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "StreamDetails", "identifier": "StreamDetails" })

export type TranscodeDecision = { readonly "canDirectPlay": boolean, readonly "canTranscode": boolean, readonly "transcodeReason"?: globalThis.ReadonlyArray<string>, readonly "errorReason"?: string, readonly "transcodeParams"?: string, readonly "sourceStream"?: StreamDetails, readonly "transcodeStream"?: StreamDetails } & { readonly [x: string]: Schema.Json }

export const TranscodeDecision = Schema.StructWithRest(Schema.Struct({ "canDirectPlay": Schema.Boolean, "canTranscode": Schema.Boolean, "transcodeReason": Schema.optionalKey(Schema.Array(Schema.String)), "errorReason": Schema.optionalKey(Schema.String.annotate({ "default": "" })), "transcodeParams": Schema.optionalKey(Schema.String), "sourceStream": Schema.optionalKey(StreamDetails), "transcodeStream": Schema.optionalKey(StreamDetails) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "title": "TranscodeDecision", "identifier": "TranscodeDecision" })

export type GetPodcastEpisodeSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "podcastEpisode": PodcastEpisode } & { readonly [x: string]: Schema.Json }

export const GetPodcastEpisodeSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "podcastEpisode": PodcastEpisode }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPodcastEpisodeSuccessResponse" })

export type GetPodcastEpisodeResponse = { readonly "subsonic-response"?: GetPodcastEpisodeSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPodcastEpisodeResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPodcastEpisodeSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `podcastEpisode` element on success.", "identifier": "GetPodcastEpisodeResponse" })

export type PodcastChannel = { readonly "id": string, readonly "url": string, readonly "title"?: string, readonly "description"?: string, readonly "coverArt"?: string, readonly "originalImageUrl"?: string, readonly "status": PodcastStatus, readonly "errorMessage"?: string, readonly "episode"?: globalThis.ReadonlyArray<PodcastEpisode> } & { readonly [x: string]: Schema.Json }

export const PodcastChannel = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The channel ID" }), "url": Schema.String.annotate({ "description": "Podcast channel URL" }), "title": Schema.optionalKey(Schema.String.annotate({ "description": "The channel title" })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "The channel description" })), "coverArt": Schema.optionalKey(Schema.String.annotate({ "description": "ID used for retrieving cover art" })), "originalImageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "URL for original image of podcast channel" })), "status": PodcastStatus, "errorMessage": Schema.optionalKey(Schema.String.annotate({ "description": "An error message" })), "episode": Schema.optionalKey(Schema.Array(PodcastEpisode).annotate({ "description": "Podcast episodes with this channel" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A Podcast channel", "identifier": "PodcastChannel" })

export type Podcasts = { readonly "channel"?: globalThis.ReadonlyArray<PodcastChannel> } & { readonly [x: string]: Schema.Json }

export const Podcasts = Schema.StructWithRest(Schema.Struct({ "channel": Schema.optionalKey(Schema.Array(PodcastChannel).annotate({ "description": "Podcast channel(s)" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Podcasts.", "identifier": "Podcasts" })

export type GetPodcastsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "podcasts": Podcasts } & { readonly [x: string]: Schema.Json }

export const GetPodcastsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "podcasts": Podcasts }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetPodcastsSuccessResponse" })

export type GetPodcastsResponse = { readonly "subsonic-response"?: GetPodcastsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetPodcastsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetPodcastsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `podcasts` element on success.", "identifier": "GetPodcastsResponse" })

export type Songs = { readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const Songs = Schema.StructWithRest(Schema.Struct({ "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "List of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Songs list.", "identifier": "Songs" })

export type GetRandomSongsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "randomSongs": Songs } & { readonly [x: string]: Schema.Json }

export const GetRandomSongsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "randomSongs": Songs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetRandomSongsSuccessResponse" })

export type GetRandomSongsResponse = { readonly "subsonic-response"?: GetRandomSongsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetRandomSongsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetRandomSongsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `randomSongs` element on success.", "identifier": "GetRandomSongsResponse" })

export type ScanStatus = { readonly "scanning": boolean, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const ScanStatus = Schema.StructWithRest(Schema.Struct({ "scanning": Schema.Boolean.annotate({ "description": "The status of the scan" }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Scanned item count" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Scan status information.", "identifier": "ScanStatus" })

export type GetScanStatusSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "scanStatus": ScanStatus } & { readonly [x: string]: Schema.Json }

export const GetScanStatusSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "scanStatus": ScanStatus }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetScanStatusSuccessResponse" })

export type GetScanStatusResponse = { readonly "subsonic-response"?: GetScanStatusSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetScanStatusResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetScanStatusSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `scanStatus` element on success.", "identifier": "GetScanStatusResponse" })

export type GetSharesSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "shares": Shares } & { readonly [x: string]: Schema.Json }

export const GetSharesSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "shares": Shares }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSharesSuccessResponse" })

export type GetSharesResponse = { readonly "subsonic-response"?: GetSharesSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSharesResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSharesSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `shares` element on success.", "identifier": "GetSharesResponse" })

export type SimilarSongs = { readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const SimilarSongs = Schema.StructWithRest(Schema.Struct({ "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "List of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "SimilarSongs list.", "identifier": "SimilarSongs" })

export type GetSimilarSongsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "similarSongs": SimilarSongs } & { readonly [x: string]: Schema.Json }

export const GetSimilarSongsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "similarSongs": SimilarSongs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSimilarSongsSuccessResponse" })

export type GetSimilarSongsResponse = { readonly "subsonic-response"?: GetSimilarSongsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSimilarSongsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSimilarSongsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `similarSongs` element on success.", "identifier": "GetSimilarSongsResponse" })

export type SimilarSongs2 = { readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const SimilarSongs2 = Schema.StructWithRest(Schema.Struct({ "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "List of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "SimilarSongs2 list.", "identifier": "SimilarSongs2" })

export type GetSimilarSongs2SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "similarSongs2": SimilarSongs2 } & { readonly [x: string]: Schema.Json }

export const GetSimilarSongs2SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "similarSongs2": SimilarSongs2 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSimilarSongs2SuccessResponse" })

export type GetSimilarSongs2Response = { readonly "subsonic-response"?: GetSimilarSongs2SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSimilarSongs2Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSimilarSongs2SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `similarSongs2` element on success.", "identifier": "GetSimilarSongs2Response" })

export type GetSonicSimilarTracksSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "sonicMatch": globalThis.ReadonlyArray<SonicMatch> } & { readonly [x: string]: Schema.Json }

export const GetSonicSimilarTracksSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "sonicMatch": Schema.Array(SonicMatch).annotate({ "description": "A list of similar tracks with similarity values." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSonicSimilarTracksSuccessResponse" })

export type GetSonicSimilarTracksResponse = { readonly "subsonic-response"?: GetSonicSimilarTracksSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSonicSimilarTracksResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSonicSimilarTracksSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a direct `sonicMatch` array on success.", "identifier": "GetSonicSimilarTracksResponse" })

export type GetSongSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "song": Child } & { readonly [x: string]: Schema.Json }

export const GetSongSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "song": Child }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSongSuccessResponse" })

export type GetSongResponse = { readonly "subsonic-response"?: GetSongSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSongResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSongSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `song` element on success.", "identifier": "GetSongResponse" })

export type GetSongsByGenreSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "songsByGenre": Songs } & { readonly [x: string]: Schema.Json }

export const GetSongsByGenreSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "songsByGenre": Songs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetSongsByGenreSuccessResponse" })

export type GetSongsByGenreResponse = { readonly "subsonic-response"?: GetSongsByGenreSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetSongsByGenreResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetSongsByGenreSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `songsByGenre` element on success.", "identifier": "GetSongsByGenreResponse" })

export type Starred = { readonly "artist"?: globalThis.ReadonlyArray<Artist>, readonly "album"?: globalThis.ReadonlyArray<Child>, readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const Starred = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.Array(Artist).annotate({ "description": "Starred artists" })), "album": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Starred albums" })), "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Starred songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "starred.", "identifier": "Starred" })

export type GetStarredSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "starred": Starred } & { readonly [x: string]: Schema.Json }

export const GetStarredSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "starred": Starred }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetStarredSuccessResponse" })

export type GetStarredResponse = { readonly "subsonic-response"?: GetStarredSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetStarredResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetStarredSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `starred` element on success.", "identifier": "GetStarredResponse" })

export type Starred2 = { readonly "artist"?: globalThis.ReadonlyArray<ArtistID3>, readonly "album"?: globalThis.ReadonlyArray<AlbumID3>, readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const Starred2 = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "Starred artists" })), "album": Schema.optionalKey(Schema.Array(AlbumID3).annotate({ "description": "Starred albums" })), "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Starred songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Starred2.", "identifier": "Starred2" })

export type GetStarred2SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "starred2": Starred2 } & { readonly [x: string]: Schema.Json }

export const GetStarred2SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "starred2": Starred2 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetStarred2SuccessResponse" })

export type GetStarred2Response = { readonly "subsonic-response"?: GetStarred2SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetStarred2Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetStarred2SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `starred2` element on success.", "identifier": "GetStarred2Response" })

export type TopSongs = { readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const TopSongs = Schema.StructWithRest(Schema.Struct({ "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "List of songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "TopSongs list.", "identifier": "TopSongs" })

export type GetTopSongsSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "topSongs": TopSongs } & { readonly [x: string]: Schema.Json }

export const GetTopSongsSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "topSongs": TopSongs }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetTopSongsSuccessResponse" })

export type GetTopSongsResponse = { readonly "subsonic-response"?: GetTopSongsSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetTopSongsResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetTopSongsSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `topSongs` element on success.", "identifier": "GetTopSongsResponse" })

export type User = { readonly "username": string, readonly "scrobblingEnabled": boolean, readonly "maxBitRate"?: number, readonly "adminRole": boolean, readonly "settingsRole": boolean, readonly "downloadRole": boolean, readonly "uploadRole": boolean, readonly "playlistRole": boolean, readonly "coverArtRole": boolean, readonly "commentRole": boolean, readonly "podcastRole": boolean, readonly "streamRole": boolean, readonly "jukeboxRole": boolean, readonly "shareRole": boolean, readonly "videoConversionRole": boolean, readonly "avatarLastChanged"?: string, readonly "folder"?: globalThis.ReadonlyArray<number> } & { readonly [x: string]: Schema.Json }

export const User = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "Username" }), "scrobblingEnabled": Schema.Boolean.annotate({ "description": "Scrobbling enabled" }), "maxBitRate": Schema.optionalKey(Schema.Int), "adminRole": Schema.Boolean.annotate({ "description": "Whether the user is an admin" }), "settingsRole": Schema.Boolean.annotate({ "description": "Whether the user is can edit settings" }), "downloadRole": Schema.Boolean.annotate({ "description": "Whether the user can download" }), "uploadRole": Schema.Boolean.annotate({ "description": "Whether the user can upload" }), "playlistRole": Schema.Boolean.annotate({ "description": "Whether the user can create playlists" }), "coverArtRole": Schema.Boolean.annotate({ "description": "Whether the user can get cover art" }), "commentRole": Schema.Boolean.annotate({ "description": "Whether the user can create comments" }), "podcastRole": Schema.Boolean.annotate({ "description": "Whether the user can create/refresh podcasts" }), "streamRole": Schema.Boolean.annotate({ "description": "Whether the user can stream" }), "jukeboxRole": Schema.Boolean.annotate({ "description": "Whether the user can control the jukebox" }), "shareRole": Schema.Boolean.annotate({ "description": "Whether the user can create a stream" }), "videoConversionRole": Schema.Boolean.annotate({ "description": "Whether the user can convert videos" }), "avatarLastChanged": Schema.optionalKey(Schema.String.annotate({ "description": "Last time the avatar was changed [ISO 8601]", "format": "date-time" })), "folder": Schema.optionalKey(Schema.Array(Schema.Int).annotate({ "description": "Folder ID(s)" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "user.", "identifier": "User" })

export type GetUserSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "user": User } & { readonly [x: string]: Schema.Json }

export const GetUserSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "user": User }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetUserSuccessResponse" })

export type GetUserResponse = { readonly "subsonic-response"?: GetUserSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetUserResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetUserSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `user` element on success.", "identifier": "GetUserResponse" })

export type Users = { readonly "user"?: globalThis.ReadonlyArray<User> } & { readonly [x: string]: Schema.Json }

export const Users = Schema.StructWithRest(Schema.Struct({ "user": Schema.optionalKey(Schema.Array(User).annotate({ "description": "Array of users" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "users.", "identifier": "Users" })

export type GetUsersSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "users": Users } & { readonly [x: string]: Schema.Json }

export const GetUsersSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "users": Users }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetUsersSuccessResponse" })

export type GetUsersResponse = { readonly "subsonic-response"?: GetUsersSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetUsersResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetUsersSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `user` element on success.", "identifier": "GetUsersResponse" })

export type VideoInfo = { readonly [x: string]: Schema.Json }

export const VideoInfo = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" })).annotate({ "description": "videoInfo. TODO", "identifier": "VideoInfo" })

export type GetVideoInfoSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "videoInfo": VideoInfo } & { readonly [x: string]: Schema.Json }

export const GetVideoInfoSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "videoInfo": VideoInfo }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetVideoInfoSuccessResponse" })

export type GetVideoInfoResponse = { readonly "subsonic-response"?: GetVideoInfoSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetVideoInfoResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetVideoInfoSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `videoInfo` element on success.", "identifier": "GetVideoInfoResponse" })

export type Videos = { readonly [x: string]: Schema.Json }

export const Videos = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" })).annotate({ "description": "videos. TODO", "identifier": "Videos" })

export type GetVideosSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "videos": Videos } & { readonly [x: string]: Schema.Json }

export const GetVideosSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "videos": Videos }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetVideosSuccessResponse" })

export type GetVideosResponse = { readonly "subsonic-response"?: GetVideosSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetVideosResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetVideosSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `videos` element on success.", "identifier": "GetVideosResponse" })

export type JukeboxAction = "get" | "status" | "set" | "start" | "stop" | "skip" | "add" | "clear" | "remove" | "shuffle" | "setGain"

export const JukeboxAction = Schema.Literals(["get", "status", "set", "start", "stop", "skip", "add", "clear", "remove", "shuffle", "setGain"]).annotate({ "description": "JukeBox action.", "identifier": "JukeboxAction" })

export type JukeboxStatus = { readonly "currentIndex": number, readonly "playing": boolean, readonly "volume": number, readonly "position"?: number } & { readonly [x: string]: Schema.Json }

export const JukeboxStatus = Schema.StructWithRest(Schema.Struct({ "currentIndex": Schema.Number.annotate({ "description": "The current index of the song being played" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playing": Schema.Boolean.annotate({ "description": "Whether the queue is currently playing" }), "volume": Schema.Number.annotate({ "description": "Volume, in a range of [0.0, 1.0]", "format": "float" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(1).annotate({ "expected": "a value less than or equal to 1" })), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "The current position of the track in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "jukeboxStatus.", "identifier": "JukeboxStatus" })

export type JukeboxPlaylist = { readonly "currentIndex": number, readonly "playing": boolean, readonly "volume": number, readonly "position"?: number, readonly "entry"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const JukeboxPlaylist = Schema.StructWithRest(Schema.Struct({ "currentIndex": Schema.Number.annotate({ "description": "The current index of the song being played" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "playing": Schema.Boolean.annotate({ "description": "Whether the queue is currently playing" }), "volume": Schema.Number.annotate({ "description": "Volume, in a range of [0.0, 1.0]", "format": "float" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(1).annotate({ "expected": "a value less than or equal to 1" })), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "The current position of the track in seconds" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "entry": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "The songs currently enqueued in the jukebox" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "jukeboxStatus.", "identifier": "JukeboxPlaylist" })

export type JukeboxControlSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "jukeboxStatus"?: JukeboxStatus, readonly "jukeboxPlaylist"?: JukeboxPlaylist } & { readonly [x: string]: Schema.Json }

export const JukeboxControlSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "jukeboxStatus": Schema.optionalKey(JukeboxStatus), "jukeboxPlaylist": Schema.optionalKey(JukeboxPlaylist) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "JukeboxControlSuccessResponse" })

export type JukeboxControlResponse = { readonly "subsonic-response"?: JukeboxControlSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const JukeboxControlResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([JukeboxControlSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested :\n\n- jukeboxStatus for all actions but get\n- jukeboxPlaylist for get action", "identifier": "JukeboxControlResponse" })

export type SearchResult = { readonly [x: string]: Schema.Json }

export const SearchResult = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" })).annotate({ "description": "searchResult. TODO", "identifier": "SearchResult" })

export type SearchSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "searchResult": SearchResult } & { readonly [x: string]: Schema.Json }

export const SearchSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "searchResult": SearchResult }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "SearchSuccessResponse" })

export type SearchResponse = { readonly "subsonic-response"?: SearchSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const SearchResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([SearchSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `searchResult` element on success.", "identifier": "SearchResponse" })

export type SearchResult2 = { readonly "artist"?: globalThis.ReadonlyArray<Artist>, readonly "album"?: globalThis.ReadonlyArray<Child>, readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const SearchResult2 = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.Array(Artist).annotate({ "description": "Starred artists" })), "album": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Starred albums" })), "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Starred songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "searchResult2", "identifier": "SearchResult2" })

export type Search2SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "searchResult2": SearchResult2 } & { readonly [x: string]: Schema.Json }

export const Search2SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "searchResult2": SearchResult2 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "Search2SuccessResponse" })

export type Search2Response = { readonly "subsonic-response"?: Search2SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const Search2Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([Search2SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `searchResult2` element on success.", "identifier": "Search2Response" })

export type SearchResult3 = { readonly "artist"?: globalThis.ReadonlyArray<ArtistID3>, readonly "album"?: globalThis.ReadonlyArray<AlbumID3>, readonly "song"?: globalThis.ReadonlyArray<Child> } & { readonly [x: string]: Schema.Json }

export const SearchResult3 = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.Array(ArtistID3).annotate({ "description": "Matching artists" })), "album": Schema.optionalKey(Schema.Array(AlbumID3).annotate({ "description": "Matching albums" })), "song": Schema.optionalKey(Schema.Array(Child).annotate({ "description": "Matching songs" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "searchResult3", "identifier": "SearchResult3" })

export type Search3SuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "searchResult3": SearchResult3 } & { readonly [x: string]: Schema.Json }

export const Search3SuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "searchResult3": SearchResult3 }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "Search3SuccessResponse" })

export type Search3Response = { readonly "subsonic-response"?: Search3SuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const Search3Response = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([Search3SuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `searchResult3` element on success.", "identifier": "Search3Response" })

export type StartScanSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "scanStatus": ScanStatus } & { readonly [x: string]: Schema.Json }

export const StartScanSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "scanStatus": ScanStatus }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "StartScanSuccessResponse" })

export type StartScanResponse = { readonly "subsonic-response"?: StartScanSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const StartScanResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([StartScanSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested `scanStatus` element on success.", "identifier": "StartScanResponse" })

export type TokenInfo = { readonly "username": string } & { readonly [x: string]: Schema.Json }

export const TokenInfo = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "Username associated with token" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "Information about an API key", "identifier": "TokenInfo" })

export type GetTokenInfoSuccessResponse = { readonly "version": string, readonly "type": string, readonly "serverVersion": string, readonly "openSubsonic": boolean, readonly "status": "ok", readonly "tokenInfo": TokenInfo } & { readonly [x: string]: Schema.Json }

export const GetTokenInfoSuccessResponse = Schema.StructWithRest(Schema.Struct({ "version": Schema.String.annotate({ "description": "The server supported Subsonic API version." }), "type": Schema.String.annotate({ "description": "The server actual name. [Ex: Navidrome or gonic]" }), "serverVersion": Schema.String.annotate({ "description": "The server version." }), "openSubsonic": Schema.Boolean.annotate({ "description": "Must return true if the server support OpenSubsonic API v1" }), "status": Schema.Literal("ok").annotate({ "description": "The command result. `ok`" }), "tokenInfo": TokenInfo }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "identifier": "GetTokenInfoSuccessResponse" })

export type GetTokenInfoResponse = { readonly "subsonic-response"?: GetTokenInfoSuccessResponse | SubsonicFailureResponse } & { readonly [x: string]: Schema.Json }

export const GetTokenInfoResponse = Schema.StructWithRest(Schema.Struct({ "subsonic-response": Schema.optionalKey(Schema.Union([GetTokenInfoSuccessResponse, SubsonicFailureResponse], { mode: "oneOf" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]).annotate({ "description": "A subsonic-response element with a nested tokenInfo on success, or error 44 on invalid token.", "identifier": "GetTokenInfoResponse" })

export type GetAddChatMessageQuery = { readonly "message": string }

export const GetAddChatMessageQuery = Schema.Struct({ "message": Schema.String })

export type GetAddChatMessage200 = SubsonicResponse

export const GetAddChatMessage200 = SubsonicResponse

export type PostAddChatMessageRequestFormUrlEncoded = { readonly "message": string } & { readonly [x: string]: Schema.Json }

export const PostAddChatMessageRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "message": Schema.String.annotate({ "description": "The chat message." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostAddChatMessage200 = SubsonicResponse

export const PostAddChatMessage200 = SubsonicResponse

export type ChangePasswordQuery = { readonly "username": string, readonly "password": string }

export const ChangePasswordQuery = Schema.Struct({ "username": Schema.String, "password": Schema.String })

export type ChangePassword200 = SubsonicResponse

export const ChangePassword200 = SubsonicResponse

export type PostChangePasswordRequestFormUrlEncoded = { readonly "username": string, readonly "password": string } & { readonly [x: string]: Schema.Json }

export const PostChangePasswordRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The name of the user which should change its password." }), "password": Schema.String.annotate({ "description": "The new password of the new user, either in clear text of hex-encoded (see above)." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostChangePassword200 = SubsonicResponse

export const PostChangePassword200 = SubsonicResponse

export type CreateBookmarkQuery = { readonly "id": string, readonly "position": number, readonly "comment"?: string }

export const CreateBookmarkQuery = Schema.Struct({ "id": Schema.String, "position": Schema.Int, "comment": Schema.optionalKey(Schema.String) })

export type CreateBookmark200 = SubsonicResponse

export const CreateBookmark200 = SubsonicResponse

export type PostCreateBookmarkRequestFormUrlEncoded = { readonly "id": string, readonly "position": number, readonly "comment"?: string } & { readonly [x: string]: Schema.Json }

export const PostCreateBookmarkRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the media file to bookmark. If a bookmark already exists for this file it will be overwritten." }), "position": Schema.Number.annotate({ "description": "The position (in milliseconds) within the media file." }).check(Schema.isInt().annotate({ "expected": "an integer" })), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "A user-defined comment." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreateBookmark200 = SubsonicResponse

export const PostCreateBookmark200 = SubsonicResponse

export type CreateInternetRadioStationQuery = { readonly "streamUrl": string, readonly "name": string, readonly "homepageUrl"?: string }

export const CreateInternetRadioStationQuery = Schema.Struct({ "streamUrl": Schema.String, "name": Schema.String, "homepageUrl": Schema.optionalKey(Schema.String) })

export type CreateInternetRadioStation200 = SubsonicResponse

export const CreateInternetRadioStation200 = SubsonicResponse

export type PostCreateInternetRadioStationRequestFormUrlEncoded = { readonly "streamUrl": string, readonly "name": string, readonly "homepageUrl"?: string } & { readonly [x: string]: Schema.Json }

export const PostCreateInternetRadioStationRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "streamUrl": Schema.String.annotate({ "description": "The stream URL for the station." }), "name": Schema.String.annotate({ "description": "The station name." }), "homepageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "The home page URL for the station." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreateInternetRadioStation200 = SubsonicResponse

export const PostCreateInternetRadioStation200 = SubsonicResponse

export type CreatePlaylistQuery = { readonly "playlistId"?: string, readonly "name"?: string, readonly "songId"?: globalThis.ReadonlyArray<string> }

export const CreatePlaylistQuery = Schema.Struct({ "playlistId": Schema.optionalKey(Schema.String), "name": Schema.optionalKey(Schema.String), "songId": Schema.optionalKey(Schema.Array(Schema.String)) })

export type CreatePlaylist200 = CreatePlaylistResponse

export const CreatePlaylist200 = CreatePlaylistResponse

export type PostCreatePlaylistRequestFormUrlEncoded = { readonly "playlistId"?: string, readonly "name"?: string, readonly "songId"?: globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json }

export const PostCreatePlaylistRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "playlistId": Schema.optionalKey(Schema.String.annotate({ "description": "The playlist ID. Required if updating an existing playlist." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "The human-readable name of the playlist. Required if creating a new playlist." })), "songId": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "ID of a song in the playlist. Use one `songId` parameter for each song in the playlist." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreatePlaylist200 = CreatePlaylistResponse

export const PostCreatePlaylist200 = CreatePlaylistResponse

export type CreatePodcastChannelQuery = { readonly "url": string }

export const CreatePodcastChannelQuery = Schema.Struct({ "url": Schema.String })

export type CreatePodcastChannel200 = SubsonicResponse

export const CreatePodcastChannel200 = SubsonicResponse

export type PostCreatePodcastChannelRequestFormUrlEncoded = { readonly "url": string } & { readonly [x: string]: Schema.Json }

export const PostCreatePodcastChannelRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "url": Schema.String.annotate({ "description": "The URL of the Podcast to add." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreatePodcastChannel200 = SubsonicResponse

export const PostCreatePodcastChannel200 = SubsonicResponse

export type CreateShareQuery = { readonly "id": globalThis.ReadonlyArray<string>, readonly "description"?: string, readonly "expires"?: number }

export const CreateShareQuery = Schema.Struct({ "id": Schema.Array(Schema.String), "description": Schema.optionalKey(Schema.String), "expires": Schema.optionalKey(Schema.Int) })

export type CreateShare200 = CreateSharesResponse

export const CreateShare200 = CreateSharesResponse

export type PostCreateShareRequestFormUrlEncoded = { readonly "id": globalThis.ReadonlyArray<string>, readonly "description"?: string, readonly "expires"?: number } & { readonly [x: string]: Schema.Json }

export const PostCreateShareRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.Array(Schema.String).annotate({ "description": "ID of a song, album or video to share. Use one id parameter for each entry to share." }), "description": Schema.optionalKey(Schema.String.annotate({ "description": "A user-defined description that will be displayed to people visiting the shared media." })), "expires": Schema.optionalKey(Schema.Number.annotate({ "description": "The time at which the share expires. Given as milliseconds since 1970." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreateShare200 = CreateSharesResponse

export const PostCreateShare200 = CreateSharesResponse

export type CreateUserQuery = { readonly "username": string, readonly "password": string, readonly "email": string, readonly "ldapAuthenticated"?: boolean, readonly "adminRole"?: boolean, readonly "settingsRole"?: boolean, readonly "streamRole"?: boolean, readonly "jukeboxRole"?: boolean, readonly "downloadRole"?: boolean, readonly "uploadRole"?: boolean, readonly "playlistRole"?: boolean, readonly "coverArtRole"?: boolean, readonly "commentRole"?: boolean, readonly "podcastRole"?: boolean, readonly "shareRole"?: boolean, readonly "videoConversionRole"?: boolean, readonly "musicFolderId"?: globalThis.ReadonlyArray<string> }

export const CreateUserQuery = Schema.Struct({ "username": Schema.String, "password": Schema.String, "email": Schema.String, "ldapAuthenticated": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "adminRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "settingsRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })), "streamRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })), "jukeboxRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "downloadRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "uploadRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "playlistRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "coverArtRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "commentRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "podcastRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "shareRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "videoConversionRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "musicFolderId": Schema.optionalKey(Schema.Array(Schema.String)) })

export type CreateUser200 = SubsonicResponse

export const CreateUser200 = SubsonicResponse

export type PostCreateUserRequestFormUrlEncoded = { readonly "username": string, readonly "password": string, readonly "email": string, readonly "ldapAuthenticated"?: boolean, readonly "adminRole"?: boolean, readonly "settingsRole"?: boolean, readonly "streamRole"?: boolean, readonly "jukeboxRole"?: boolean, readonly "downloadRole"?: boolean, readonly "uploadRole"?: boolean, readonly "playlistRole"?: boolean, readonly "coverArtRole"?: boolean, readonly "commentRole"?: boolean, readonly "podcastRole"?: boolean, readonly "shareRole"?: boolean, readonly "videoConversionRole"?: boolean, readonly "musicFolderId"?: globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json }

export const PostCreateUserRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The name of the new user." }), "password": Schema.String.annotate({ "description": "The password of the new user, either in clear text or hex-encoded." }), "email": Schema.String.annotate({ "description": "The email address of the new user." }), "ldapAuthenticated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is authenticated in LDAP.", "default": false })), "adminRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is administrator.", "default": false })), "settingsRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to change personal settings and password.", "default": true })), "streamRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to play files.", "default": true })), "jukeboxRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to play files in jukebox mode.", "default": false })), "downloadRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to download files.", "default": false })), "uploadRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to upload files.", "default": false })), "playlistRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to create and delete playlists. Since 1.8.0, changing this role has no effect.", "default": false })), "coverArtRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to change cover art and tags.", "default": false })), "commentRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to create and edit comments and ratings.", "default": false })), "podcastRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to administrate Podcasts.", "default": false })), "shareRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.8.0) Whether the user is allowed to share files with anyone.", "default": false })), "videoConversionRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.15.0) Whether the user is allowed to start video conversions.", "default": false })), "musicFolderId": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "(Since 1.12.0) IDs of the music folders the user is allowed access to. Include the parameter once for each folder. Default all folders." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostCreateUser200 = SubsonicResponse

export const PostCreateUser200 = SubsonicResponse

export type DeleteBookmarkQuery = { readonly "id": string }

export const DeleteBookmarkQuery = Schema.Struct({ "id": Schema.String })

export type DeleteBookmark200 = SubsonicResponse

export const DeleteBookmark200 = SubsonicResponse

export type PostDeleteBookmarkRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeleteBookmarkRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the media file for which to delete the bookmark. Other users’ bookmarks are not affected." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeleteBookmark200 = SubsonicResponse

export const PostDeleteBookmark200 = SubsonicResponse

export type DeleteInternetRadioStationQuery = { readonly "id": string }

export const DeleteInternetRadioStationQuery = Schema.Struct({ "id": Schema.String })

export type DeleteInternetRadioStation200 = SubsonicResponse

export const DeleteInternetRadioStation200 = SubsonicResponse

export type PostDeleteInternetRadioStationRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeleteInternetRadioStationRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID for the station." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeleteInternetRadioStation200 = SubsonicResponse

export const PostDeleteInternetRadioStation200 = SubsonicResponse

export type DeletePlaylistQuery = { readonly "id": string }

export const DeletePlaylistQuery = Schema.Struct({ "id": Schema.String })

export type DeletePlaylist200 = SubsonicResponse

export const DeletePlaylist200 = SubsonicResponse

export type PostDeletePlaylistRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeletePlaylistRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the playlist to delete, as obtained by `getPlaylists`." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeletePlaylist200 = SubsonicResponse

export const PostDeletePlaylist200 = SubsonicResponse

export type DeletePodcastChannelQuery = { readonly "id": string }

export const DeletePodcastChannelQuery = Schema.Struct({ "id": Schema.String })

export type DeletePodcastChannel200 = SubsonicResponse

export const DeletePodcastChannel200 = SubsonicResponse

export type PostDeletePodcastChannelRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeletePodcastChannelRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the Podcast channel to delete." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeletePodcastChannel200 = SubsonicResponse

export const PostDeletePodcastChannel200 = SubsonicResponse

export type DeletePodcastEpisodeQuery = { readonly "id": string }

export const DeletePodcastEpisodeQuery = Schema.Struct({ "id": Schema.String })

export type DeletePodcastEpisode200 = SubsonicResponse

export const DeletePodcastEpisode200 = SubsonicResponse

export type PostDeletePodcastEpisodeRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeletePodcastEpisodeRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the Podcast episode to delete." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeletePodcastEpisode200 = SubsonicResponse

export const PostDeletePodcastEpisode200 = SubsonicResponse

export type DeleteShareQuery = { readonly "id": string }

export const DeleteShareQuery = Schema.Struct({ "id": Schema.String })

export type DeleteShare200 = SubsonicResponse

export const DeleteShare200 = SubsonicResponse

export type PostDeleteShareRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDeleteShareRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the share to delete." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeleteShare200 = SubsonicResponse

export const PostDeleteShare200 = SubsonicResponse

export type DeleteUserQuery = { readonly "username": string }

export const DeleteUserQuery = Schema.Struct({ "username": Schema.String })

export type DeleteUser200 = SubsonicResponse

export const DeleteUser200 = SubsonicResponse

export type PostDeleteUserRequestFormUrlEncoded = { readonly "username": string } & { readonly [x: string]: Schema.Json }

export const PostDeleteUserRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The name of the user to delete." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDeleteUser200 = SubsonicResponse

export const PostDeleteUser200 = SubsonicResponse

export type DownloadQuery = { readonly "id": string }

export const DownloadQuery = Schema.Struct({ "id": Schema.String })

export type Download200ApplicationBinary = globalThis.Uint8Array

export const Download200ApplicationBinary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type PostDownloadRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDownloadRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the file to download. Obtained by calls to getMusicDirectory." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDownload200ApplicationBinary = globalThis.Uint8Array

export const PostDownload200ApplicationBinary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type DownloadPodcastEpisodeQuery = { readonly "id": string }

export const DownloadPodcastEpisodeQuery = Schema.Struct({ "id": Schema.String })

export type DownloadPodcastEpisode200 = SubsonicResponse

export const DownloadPodcastEpisode200 = SubsonicResponse

export type PostDownloadPodcastEpisodeRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostDownloadPodcastEpisodeRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the Podcast episode to download." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostDownloadPodcastEpisode200 = SubsonicResponse

export const PostDownloadPodcastEpisode200 = SubsonicResponse

export type FindSonicPathQuery = { readonly "startSongId": string, readonly "endSongId": string, readonly "count"?: number }

export const FindSonicPathQuery = Schema.Struct({ "startSongId": Schema.String, "endSongId": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 25 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))) })

export type FindSonicPath200 = FindSonicPathResponse

export const FindSonicPath200 = FindSonicPathResponse

export type PostFindSonicPathRequestFormUrlEncoded = { readonly "startSongId": string, readonly "endSongId": string, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostFindSonicPathRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "startSongId": Schema.String.annotate({ "description": "The ID of the starting song." }), "endSongId": Schema.String.annotate({ "description": "The ID of the ending/target song." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of songs in the path.", "default": 25 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostFindSonicPath200 = FindSonicPathResponse

export const PostFindSonicPath200 = FindSonicPathResponse

export type GetAlbumQuery = { readonly "id": string }

export const GetAlbumQuery = Schema.Struct({ "id": Schema.String })

export type GetAlbum200 = GetAlbumResponse

export const GetAlbum200 = GetAlbumResponse

export type PostGetAlbumRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetAlbumRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The album ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAlbum200 = GetAlbumResponse

export const PostGetAlbum200 = GetAlbumResponse

export type GetAlbumInfoQuery = { readonly "id": string }

export const GetAlbumInfoQuery = Schema.Struct({ "id": Schema.String })

export type GetAlbumInfo200 = GetAlbumInfoResponse

export const GetAlbumInfo200 = GetAlbumInfoResponse

export type PostGetAlbumInfoRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetAlbumInfoRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The album ID or song ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAlbumInfo200 = GetAlbumInfoResponse

export const PostGetAlbumInfo200 = GetAlbumInfoResponse

export type GetAlbumInfo2Query = { readonly "id": string }

export const GetAlbumInfo2Query = Schema.Struct({ "id": Schema.String })

export type GetAlbumInfo2200 = GetAlbumInfoResponse

export const GetAlbumInfo2200 = GetAlbumInfoResponse

export type PostGetAlbumInfo2RequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetAlbumInfo2RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The album ID or song ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAlbumInfo2200 = GetAlbumInfoResponse

export const PostGetAlbumInfo2200 = GetAlbumInfoResponse

export type GetAlbumListQuery = { readonly "type": AlbumListType, readonly "size"?: number, readonly "offset"?: number, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "genre"?: string, readonly "musicFolderId"?: string }

export const GetAlbumListQuery = Schema.Struct({ "type": AlbumListType, "size": Schema.optionalKey(Schema.Number.annotate({ "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "fromYear": Schema.optionalKey(Schema.Int), "toYear": Schema.optionalKey(Schema.Int), "genre": Schema.optionalKey(Schema.String), "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetAlbumList200 = GetAlbumListResponse

export const GetAlbumList200 = GetAlbumListResponse

export type PostGetAlbumListRequestFormUrlEncoded = { readonly "type": AlbumListType, readonly "size"?: number, readonly "offset"?: number, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "genre"?: string, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetAlbumListRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "type": AlbumListType, "size": Schema.optionalKey(Schema.Number.annotate({ "description": "The number of albums to return. Max 500.", "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "The list offset. Useful if you for example want to page through the list of newest albums.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "fromYear": Schema.optionalKey(Schema.Number.annotate({ "description": "Required if `type=='byYear'`. The first year in the range. If `fromYear` > `toYear` a reverse chronological list is returned." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "toYear": Schema.optionalKey(Schema.Number.annotate({ "description": "Required if `type=='byYear'`. The last year in the range." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "Required if `type=='byGenre'`. The name of the genre, e.g., “Rock”." })), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.11.0) Only return albums in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAlbumList200 = GetAlbumListResponse

export const PostGetAlbumList200 = GetAlbumListResponse

export type GetAlbumList2Query = { readonly "type": AlbumListType, readonly "size"?: number, readonly "offset"?: number, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "genre"?: string, readonly "musicFolderId"?: string }

export const GetAlbumList2Query = Schema.Struct({ "type": AlbumListType, "size": Schema.optionalKey(Schema.Number.annotate({ "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "fromYear": Schema.optionalKey(Schema.Int), "toYear": Schema.optionalKey(Schema.Int), "genre": Schema.optionalKey(Schema.String), "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetAlbumList2200 = GetAlbumList2Response

export const GetAlbumList2200 = GetAlbumList2Response

export type PostGetAlbumList2RequestFormUrlEncoded = { readonly "type": AlbumListType, readonly "size"?: number, readonly "offset"?: number, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "genre"?: string, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetAlbumList2RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "type": AlbumListType, "size": Schema.optionalKey(Schema.Number.annotate({ "description": "The number of albums to return. Max 500.", "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "The list offset. Useful if you for example want to page through the list of newest albums.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "fromYear": Schema.optionalKey(Schema.Number.annotate({ "description": "Required if `type=='byYear'`. The first year in the range. If `fromYear` > `toYear` a reverse chronological list is returned." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "toYear": Schema.optionalKey(Schema.Number.annotate({ "description": "Required if `type=='byYear'`. The last year in the range." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "Required if `type=='byGenre'`. The name of the genre, e.g., “Rock”." })), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.11.0) Only return albums in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAlbumList2200 = GetAlbumList2Response

export const PostGetAlbumList2200 = GetAlbumList2Response

export type GetArtistQuery = { readonly "id": string }

export const GetArtistQuery = Schema.Struct({ "id": Schema.String })

export type GetArtist200 = GetArtistResponse

export const GetArtist200 = GetArtistResponse

export type PostGetArtistRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetArtistRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The artist ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetArtist200 = GetArtistResponse

export const PostGetArtist200 = GetArtistResponse

export type GetArtistInfoQuery = { readonly "id": string, readonly "count"?: number, readonly "includeNotPresent"?: boolean }

export const GetArtistInfoQuery = Schema.Struct({ "id": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "includeNotPresent": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })) })

export type GetArtistInfo200 = GetArtistInfoResponse

export const GetArtistInfo200 = GetArtistInfoResponse

export type PostGetArtistInfoRequestFormUrlEncoded = { readonly "id": string, readonly "count"?: number, readonly "includeNotPresent"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostGetArtistInfoRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The artist, album or song ID." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Max number of similar artists to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "includeNotPresent": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether to return artists that are not present in the media library.", "default": false })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetArtistInfo200 = GetArtistInfoResponse

export const PostGetArtistInfo200 = GetArtistInfoResponse

export type GetArtistInfo2Query = { readonly "id": string, readonly "count"?: number, readonly "includeNotPresent"?: boolean }

export const GetArtistInfo2Query = Schema.Struct({ "id": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "includeNotPresent": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })) })

export type GetArtistInfo2200 = GetArtistInfo2Response

export const GetArtistInfo2200 = GetArtistInfo2Response

export type PostGetArtistInfo2RequestFormUrlEncoded = { readonly "id": string, readonly "count"?: number, readonly "includeNotPresent"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostGetArtistInfo2RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The artist, album or song ID." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Max number of similar artists to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "includeNotPresent": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether to return artists that are not present in the media library.", "default": false })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetArtistInfo2200 = GetArtistInfo2Response

export const PostGetArtistInfo2200 = GetArtistInfo2Response

export type GetArtistsQuery = { readonly "musicFolderId"?: string }

export const GetArtistsQuery = Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetArtists200 = GetArtistsResponse

export const GetArtists200 = GetArtistsResponse

export type PostGetArtistsRequestFormUrlEncoded = { readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetArtistsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "If specified, only return artists in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetArtists200 = GetArtistsResponse

export const PostGetArtists200 = GetArtistsResponse

export type GetAvatarQuery = { readonly "username": string }

export const GetAvatarQuery = Schema.Struct({ "username": Schema.String })

export type GetAvatar200ApplicationBinary = globalThis.Uint8Array

export const GetAvatar200ApplicationBinary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type PostGetAvatarRequestFormUrlEncoded = { readonly "username": string } & { readonly [x: string]: Schema.Json }

export const PostGetAvatarRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The username for which to retrieve the avatar." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetAvatar200ApplicationBinary = globalThis.Uint8Array

export const PostGetAvatar200ApplicationBinary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type GetBookmarks200 = GetBookmarksResponse

export const GetBookmarks200 = GetBookmarksResponse

export type PostGetBookmarksRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetBookmarksRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetBookmarks200 = GetBookmarksResponse

export const PostGetBookmarks200 = GetBookmarksResponse

export type GetCaptionsQuery = { readonly "id": string, readonly "format"?: "srt" | "vtt" }

export const GetCaptionsQuery = Schema.Struct({ "id": Schema.String, "format": Schema.optionalKey(Schema.Literals(["srt", "vtt"])) })

export type GetCaptions200ApplicationBinary = globalThis.Uint8Array

export const GetCaptions200ApplicationBinary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type GetCaptions200Text = string

export const GetCaptions200Text = Schema.String

export type PostGetCaptionsRequestFormUrlEncoded = { readonly "id": string, readonly "format"?: "srt" | "vtt" } & { readonly [x: string]: Schema.Json }

export const PostGetCaptionsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the video." }), "format": Schema.optionalKey(Schema.Literals(["srt", "vtt"]).annotate({ "description": "Preferred captions format (“srt” or “vtt”)." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetCaptions200ApplicationBinary = globalThis.Uint8Array

export const PostGetCaptions200ApplicationBinary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type PostGetCaptions200Text = string

export const PostGetCaptions200Text = Schema.String

export type GetChatMessages200 = GetChatMessagesResponse

export const GetChatMessages200 = GetChatMessagesResponse

export type PostGetChatMessagesRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetChatMessagesRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetChatMessages200 = GetChatMessagesResponse

export const PostGetChatMessages200 = GetChatMessagesResponse

export type GetCoverArtQuery = { readonly "id": string, readonly "size"?: number }

export const GetCoverArtQuery = Schema.Struct({ "id": Schema.String, "size": Schema.optionalKey(Schema.Int) })

export type GetCoverArt200ApplicationBinary = globalThis.Uint8Array

export const GetCoverArt200ApplicationBinary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type PostGetCoverArtRequestFormUrlEncoded = { readonly "id": string, readonly "size"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetCoverArtRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The coverArt ID. Returned by most entities likes `Child` or `AlbumID3`" }), "size": Schema.optionalKey(Schema.Number.annotate({ "description": "If specified, scale image to this size." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetCoverArt200ApplicationBinary = globalThis.Uint8Array

export const PostGetCoverArt200ApplicationBinary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type GetGenres200 = GetGenresResponse

export const GetGenres200 = GetGenresResponse

export type PostGetGenresRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetGenresRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetGenres200 = GetGenresResponse

export const PostGetGenres200 = GetGenresResponse

export type GetIndexesQuery = { readonly "musicFolderId"?: string, readonly "ifModifiedSince"?: number }

export const GetIndexesQuery = Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String), "ifModifiedSince": Schema.optionalKey(Schema.Int) })

export type GetIndexes200 = GetIndexesResponse

export const GetIndexes200 = GetIndexesResponse

export type PostGetIndexesRequestFormUrlEncoded = { readonly "musicFolderId"?: string, readonly "ifModifiedSince"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetIndexesRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "If specified, only return artists in the music folder with the given ID. See `getMusicFolders`." })), "ifModifiedSince": Schema.optionalKey(Schema.Number.annotate({ "description": "If specified, only return a result if the artist collection has changed since the given time (in milliseconds since 1 Jan 1970)." }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetIndexes200 = GetIndexesResponse

export const PostGetIndexes200 = GetIndexesResponse

export type GetInternetRadioStations200 = GetInternetRadioStationsResponse

export const GetInternetRadioStations200 = GetInternetRadioStationsResponse

export type PostGetInternetRadioStationsRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetInternetRadioStationsRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetInternetRadioStations200 = GetInternetRadioStationsResponse

export const PostGetInternetRadioStations200 = GetInternetRadioStationsResponse

export type GetLicense200 = GetLicenseResponse

export const GetLicense200 = GetLicenseResponse

export type PostGetLicenseRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetLicenseRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetLicense200 = GetLicenseResponse

export const PostGetLicense200 = GetLicenseResponse

export type GetLyricsQuery = { readonly "artist"?: string, readonly "title"?: string }

export const GetLyricsQuery = Schema.Struct({ "artist": Schema.optionalKey(Schema.String), "title": Schema.optionalKey(Schema.String) })

export type GetLyrics200 = GetLyricsResponse

export const GetLyrics200 = GetLyricsResponse

export type PostGetLyricsRequestFormUrlEncoded = { readonly "artist"?: string, readonly "title"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetLyricsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name." })), "title": Schema.optionalKey(Schema.String.annotate({ "description": "The song title." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetLyrics200 = GetLyricsResponse

export const PostGetLyrics200 = GetLyricsResponse

export type GetLyricsBySongIdQuery = { readonly "id": string, readonly "enhanced"?: boolean }

export const GetLyricsBySongIdQuery = Schema.Struct({ "id": Schema.String, "enhanced": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })) })

export type GetLyricsBySongId200 = GetLyricsBySongIdResponse

export const GetLyricsBySongId200 = GetLyricsBySongIdResponse

export type PostGetLyricsBySongIdRequestFormUrlEncoded = { readonly "id": string, readonly "enhanced"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostGetLyricsBySongIdRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The track ID." }), "enhanced": Schema.optionalKey(Schema.Boolean.annotate({ "description": "When true, the response includes cueLine arrays with word/syllable-level timing data, required cue byteStart and byteEnd offsets into cueLine.value, and non-main kind tracks (translations, pronunciations). When false or omitted, only kind=main entries are returned with no cueLine data.", "default": false })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetLyricsBySongId200 = GetLyricsBySongIdResponse

export const PostGetLyricsBySongId200 = GetLyricsBySongIdResponse

export type GetMusicDirectoryQuery = { readonly "id": string }

export const GetMusicDirectoryQuery = Schema.Struct({ "id": Schema.String })

export type GetMusicDirectory200 = GetMusicDirectoryResponse

export const GetMusicDirectory200 = GetMusicDirectoryResponse

export type PostGetMusicDirectoryRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetMusicDirectoryRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the music folder. Obtained by calls to `getIndexes` or `getMusicDirectory`." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetMusicDirectory200 = GetMusicDirectoryResponse

export const PostGetMusicDirectory200 = GetMusicDirectoryResponse

export type GetMusicFolders200 = GetMusicFoldersResponse

export const GetMusicFolders200 = GetMusicFoldersResponse

export type PostGetMusicFoldersRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetMusicFoldersRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetMusicFolders200 = GetMusicFoldersResponse

export const PostGetMusicFolders200 = GetMusicFoldersResponse

export type GetNewestPodcastsQuery = { readonly "count"?: number }

export const GetNewestPodcastsQuery = Schema.Struct({ "count": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" }))) })

export type GetNewestPodcasts200 = GetNewestPodcastsResponse

export const GetNewestPodcasts200 = GetNewestPodcastsResponse

export type PostGetNewestPodcastsRequestFormUrlEncoded = { readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetNewestPodcastsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The maximum number of episodes to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetNewestPodcasts200 = GetNewestPodcastsResponse

export const PostGetNewestPodcasts200 = GetNewestPodcastsResponse

export type GetNowPlaying200 = GetNowPlayingResponse

export const GetNowPlaying200 = GetNowPlayingResponse

export type PostGetNowPlayingRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetNowPlayingRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetNowPlaying200 = GetNowPlayingResponse

export const PostGetNowPlaying200 = GetNowPlayingResponse

export type GetOpenSubsonicExtensions200 = GetOpenSubsonicExtensionsResponse

export const GetOpenSubsonicExtensions200 = GetOpenSubsonicExtensionsResponse

export type PostGetOpenSubsonicExtensionsRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetOpenSubsonicExtensionsRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetOpenSubsonicExtensions200 = GetOpenSubsonicExtensionsResponse

export const PostGetOpenSubsonicExtensions200 = GetOpenSubsonicExtensionsResponse

export type GetPlaylistQuery = { readonly "id": string }

export const GetPlaylistQuery = Schema.Struct({ "id": Schema.String })

export type GetPlaylist200 = GetPlaylistResponse

export const GetPlaylist200 = GetPlaylistResponse

export type PostGetPlaylistRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetPlaylistRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the playlist to return, as obtained by `getPlaylists`." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetPlaylist200 = GetPlaylistResponse

export const PostGetPlaylist200 = GetPlaylistResponse

export type GetPlaylistsQuery = { readonly "username"?: string }

export const GetPlaylistsQuery = Schema.Struct({ "username": Schema.optionalKey(Schema.String) })

export type GetPlaylists200 = GetPlaylistsResponse

export const GetPlaylists200 = GetPlaylistsResponse

export type PostGetPlaylistsRequestFormUrlEncoded = { readonly "username"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetPlaylistsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.8.0) If specified, return playlists for this user rather than for the authenticated user. The authenticated user must have admin role if this parameter is used." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetPlaylists200 = GetPlaylistsResponse

export const PostGetPlaylists200 = GetPlaylistsResponse

export type GetPlayQueue200 = GetPlayQueueResponse

export const GetPlayQueue200 = GetPlayQueueResponse

export type PostGetPlayQueueRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetPlayQueueRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetPlayQueue200 = GetPlayQueueResponse

export const PostGetPlayQueue200 = GetPlayQueueResponse

export type GetPlayQueueByIndex200 = GetPlayQueueByIndexResponse

export const GetPlayQueueByIndex200 = GetPlayQueueByIndexResponse

export type PostGetPlayQueueByIndexRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetPlayQueueByIndexRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetPlayQueueByIndex200 = GetPlayQueueByIndexResponse

export const PostGetPlayQueueByIndex200 = GetPlayQueueByIndexResponse

export type GetTranscodeDecisionQuery = { readonly "mediaId": string, readonly "mediaType": "song" | "podcast" }

export const GetTranscodeDecisionQuery = Schema.Struct({ "mediaId": Schema.String, "mediaType": Schema.Literals(["song", "podcast"]) })

export type GetTranscodeDecisionRequestJson = ClientInfo

export const GetTranscodeDecisionRequestJson = ClientInfo

export type GetTranscodeDecision200 = { readonly "transcodeDecision"?: TranscodeDecision } & { readonly [x: string]: Schema.Json }

export const GetTranscodeDecision200 = Schema.StructWithRest(Schema.Struct({ "transcodeDecision": Schema.optionalKey(TranscodeDecision) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type GetTranscodeStreamQuery = { readonly "mediaId": string, readonly "mediaType": "song" | "podcast", readonly "offset"?: number, readonly "transcodeParams": string }

export const GetTranscodeStreamQuery = Schema.Struct({ "mediaId": Schema.String, "mediaType": Schema.Literals(["song", "podcast"]), "offset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "transcodeParams": Schema.String })

export type GetTranscodeStream200Binary = globalThis.Uint8Array

export const GetTranscodeStream200Binary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type GetPodcastEpisodeQuery = { readonly "id": string }

export const GetPodcastEpisodeQuery = Schema.Struct({ "id": Schema.String })

export type GetPodcastEpisode200 = GetPodcastEpisodeResponse

export const GetPodcastEpisode200 = GetPodcastEpisodeResponse

export type PostGetPodcastEpisodeRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetPodcastEpisodeRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The podcast episode ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetPodcastEpisode200 = GetPodcastEpisodeResponse

export const PostGetPodcastEpisode200 = GetPodcastEpisodeResponse

export type GetPodcastsQuery = { readonly "id"?: string, readonly "includeEpisodes"?: boolean }

export const GetPodcastsQuery = Schema.Struct({ "id": Schema.optionalKey(Schema.String), "includeEpisodes": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })) })

export type GetPodcasts200 = GetPodcastsResponse

export const GetPodcasts200 = GetPodcastsResponse

export type PostGetPodcastsRequestFormUrlEncoded = { readonly "id"?: string, readonly "includeEpisodes"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostGetPodcastsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.9.0) If specified, only return the Podcast channel with this ID." })), "includeEpisodes": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.9.0) Whether to include Podcast episodes in the returned result.", "default": true })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetPodcasts200 = GetPodcastsResponse

export const PostGetPodcasts200 = GetPodcastsResponse

export type GetRandomSongsQuery = { readonly "size"?: number, readonly "genre"?: string, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "musicFolderId"?: string }

export const GetRandomSongsQuery = Schema.Struct({ "size": Schema.optionalKey(Schema.Number.annotate({ "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "genre": Schema.optionalKey(Schema.String), "fromYear": Schema.optionalKey(Schema.Int), "toYear": Schema.optionalKey(Schema.Int), "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetRandomSongs200 = GetRandomSongsResponse

export const GetRandomSongs200 = GetRandomSongsResponse

export type PostGetRandomSongsRequestFormUrlEncoded = { readonly "size"?: number, readonly "genre"?: string, readonly "fromYear"?: number, readonly "toYear"?: number, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetRandomSongsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "size": Schema.optionalKey(Schema.Number.annotate({ "description": "The maximum number of songs to return. Max 500.", "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "genre": Schema.optionalKey(Schema.String.annotate({ "description": "Only returns songs belonging to this genre." })), "fromYear": Schema.optionalKey(Schema.Number.annotate({ "description": "(Since 1.9.0) Only return songs from this year or later." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "toYear": Schema.optionalKey(Schema.Number.annotate({ "description": "Only return songs published before or in this year." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "Only return songs in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetRandomSongs200 = GetRandomSongsResponse

export const PostGetRandomSongs200 = GetRandomSongsResponse

export type GetScanStatus200 = GetScanStatusResponse

export const GetScanStatus200 = GetScanStatusResponse

export type PostGetScanStatusRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetScanStatusRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetScanStatus200 = GetScanStatusResponse

export const PostGetScanStatus200 = GetScanStatusResponse

export type GetShares200 = GetSharesResponse

export const GetShares200 = GetSharesResponse

export type PostGetSharesRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetSharesRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetShares200 = GetSharesResponse

export const PostGetShares200 = GetSharesResponse

export type GetSimilarSongsQuery = { readonly "id": string, readonly "count"?: number }

export const GetSimilarSongsQuery = Schema.Struct({ "id": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type GetSimilarSongs200 = GetSimilarSongsResponse

export const GetSimilarSongs200 = GetSimilarSongsResponse

export type PostGetSimilarSongsRequestFormUrlEncoded = { readonly "id": string, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetSimilarSongsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The artist, album or song ID." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Max number of songs to return.", "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetSimilarSongs200 = GetSimilarSongsResponse

export const PostGetSimilarSongs200 = GetSimilarSongsResponse

export type GetSimilarSongs2Query = { readonly "id": string, readonly "count"?: number }

export const GetSimilarSongs2Query = Schema.Struct({ "id": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type GetSimilarSongs2200 = GetSimilarSongs2Response

export const GetSimilarSongs2200 = GetSimilarSongs2Response

export type PostGetSimilarSongs2RequestFormUrlEncoded = { readonly "id": string, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetSimilarSongs2RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The artist, album or song ID." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Max number of songs to return.", "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetSimilarSongs2200 = GetSimilarSongs2Response

export const PostGetSimilarSongs2200 = GetSimilarSongs2Response

export type GetSonicSimilarTracksQuery = { readonly "id": string, readonly "count"?: number }

export const GetSonicSimilarTracksQuery = Schema.Struct({ "id": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type GetSonicSimilarTracks200 = GetSonicSimilarTracksResponse

export const GetSonicSimilarTracks200 = GetSonicSimilarTracksResponse

export type PostGetSonicSimilarTracksRequestFormUrlEncoded = { readonly "id": string, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetSonicSimilarTracksRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the song." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Max number of similar tracks to return.", "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetSonicSimilarTracks200 = GetSonicSimilarTracksResponse

export const PostGetSonicSimilarTracks200 = GetSonicSimilarTracksResponse

export type GetSongQuery = { readonly "id": string }

export const GetSongQuery = Schema.Struct({ "id": Schema.String })

export type GetSong200 = GetSongResponse

export const GetSong200 = GetSongResponse

export type PostGetSongRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetSongRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The song ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetSong200 = GetSongResponse

export const PostGetSong200 = GetSongResponse

export type GetSongsByGenreQuery = { readonly "genre": string, readonly "count"?: number, readonly "offset"?: number, readonly "musicFolderId"?: string }

export const GetSongsByGenreQuery = Schema.Struct({ "genre": Schema.String, "count": Schema.optionalKey(Schema.Number.annotate({ "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetSongsByGenre200 = GetSongsByGenreResponse

export const GetSongsByGenre200 = GetSongsByGenreResponse

export type PostGetSongsByGenreRequestFormUrlEncoded = { readonly "genre": string, readonly "count"?: number, readonly "offset"?: number, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostGetSongsByGenreRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "genre": Schema.String.annotate({ "description": "The genre, as returned by `getGenres`." }), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The maximum number of songs to return. Max 500.", "default": 10 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(500).annotate({ "expected": "a value less than or equal to 500" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "The offset. Useful if you want to page through the songs in a genre.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.12.0) Only return albums in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetSongsByGenre200 = GetSongsByGenreResponse

export const PostGetSongsByGenre200 = GetSongsByGenreResponse

export type GetStarredQuery = { readonly "musicFolderId"?: string }

export const GetStarredQuery = Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetStarred200 = GetStarredResponse

export const GetStarred200 = GetStarredResponse

export type PostGetStarredRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetStarredRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetStarred200 = GetStarredResponse

export const PostGetStarred200 = GetStarredResponse

export type GetStarred2Query = { readonly "musicFolderId"?: string }

export const GetStarred2Query = Schema.Struct({ "musicFolderId": Schema.optionalKey(Schema.String) })

export type GetStarred2200 = GetStarred2Response

export const GetStarred2200 = GetStarred2Response

export type PostGetStarred2RequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetStarred2RequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetStarred2200 = GetStarred2Response

export const PostGetStarred2200 = GetStarred2Response

export type GetTopSongsQuery = { readonly "artist"?: string, readonly "id"?: string, readonly "count"?: number }

export const GetTopSongsQuery = Schema.Struct({ "artist": Schema.optionalKey(Schema.String), "id": Schema.optionalKey(Schema.String), "count": Schema.optionalKey(Schema.Number.annotate({ "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type GetTopSongs200 = GetTopSongsResponse

export const GetTopSongs200 = GetTopSongsResponse

export type PostGetTopSongsRequestFormUrlEncoded = { readonly "artist"?: string, readonly "id"?: string, readonly "count"?: number } & { readonly [x: string]: Schema.Json }

export const PostGetTopSongsRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.String.annotate({ "description": "The artist name. Required unless the artist `id` is provided (see the `topSongsByArtistId` extension)." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "The artist ID. Requires OpenSubsonic extension `topSongsByArtistId`. Takes precedence over `artist` when both are provided." })), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "The maximum number of songs to return.", "default": 50 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetTopSongs200 = GetTopSongsResponse

export const PostGetTopSongs200 = GetTopSongsResponse

export type GetUserQuery = { readonly "username": string }

export const GetUserQuery = Schema.Struct({ "username": Schema.String })

export type GetUser200 = GetUserResponse

export const GetUser200 = GetUserResponse

export type PostGetUserRequestFormUrlEncoded = { readonly "username": string } & { readonly [x: string]: Schema.Json }

export const PostGetUserRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The name of the user to retrieve. You can only retrieve your own user unless you have admin privileges." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetUser200 = GetUserResponse

export const PostGetUser200 = GetUserResponse

export type GetUsers200 = GetUsersResponse

export const GetUsers200 = GetUsersResponse

export type PostGetUsersRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetUsersRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetUsers200 = GetUsersResponse

export const PostGetUsers200 = GetUsersResponse

export type GetVideoInfoQuery = { readonly "id": string }

export const GetVideoInfoQuery = Schema.Struct({ "id": Schema.String })

export type GetVideoInfo200 = GetVideoInfoResponse

export const GetVideoInfo200 = GetVideoInfoResponse

export type PostGetVideoInfoRequestFormUrlEncoded = { readonly "id": string } & { readonly [x: string]: Schema.Json }

export const PostGetVideoInfoRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The video ID." }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostGetVideoInfo200 = GetVideoInfoResponse

export const PostGetVideoInfo200 = GetVideoInfoResponse

export type GetVideos200 = GetVideosResponse

export const GetVideos200 = GetVideosResponse

export type PostGetVideosRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostGetVideosRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostGetVideos200 = GetVideosResponse

export const PostGetVideos200 = GetVideosResponse

export type HlsM3U8Query = { readonly "id": string, readonly "bitRate"?: number, readonly "audioTrack"?: string }

export const HlsM3U8Query = Schema.Struct({ "id": Schema.String, "bitRate": Schema.optionalKey(Schema.Int), "audioTrack": Schema.optionalKey(Schema.String) })

export type PostHlsM3U8RequestFormUrlEncoded = { readonly "id": string, readonly "bitRate"?: number, readonly "audioTrack"?: string } & { readonly [x: string]: Schema.Json }

export const PostHlsM3U8RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the media file to stream." }), "bitRate": Schema.optionalKey(Schema.Number.annotate({ "description": "If specified, the server will attempt to limit the bitrate to this value, in kilobits per second. If set to zero, no limit is imposed." }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "audioTrack": Schema.optionalKey(Schema.String.annotate({ "description": "The ID of the audio track to use. See `getVideoInfo` for how to get the list of available audio tracks for a video." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type JukeboxControlQuery = { readonly "action": JukeboxAction, readonly "index"?: number, readonly "offset"?: number, readonly "id"?: globalThis.ReadonlyArray<string>, readonly "gain"?: number }

export const JukeboxControlQuery = Schema.Struct({ "action": JukeboxAction, "index": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "offset": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "id": Schema.optionalKey(Schema.Array(Schema.String)), "gain": Schema.optionalKey(Schema.Number.annotate({ "format": "float" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(1).annotate({ "expected": "a value less than or equal to 1" }))) })

export type JukeboxControl200 = JukeboxControlResponse

export const JukeboxControl200 = JukeboxControlResponse

export type PostJukeboxControlRequestFormUrlEncoded = { readonly "action": "get" | "status" | "start" | "stop" | "clear" | "shuffle" } & { readonly [x: string]: Schema.Json } | { readonly "action": "remove", readonly "index": number } & { readonly [x: string]: Schema.Json } | { readonly "action": "skip", readonly "index": number, readonly "offset"?: number } & { readonly [x: string]: Schema.Json } | { readonly "action": "add", readonly "id": globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json } | { readonly "action": "set", readonly "id": globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json } | { readonly "action": "setGain", readonly "gain": number } & { readonly [x: string]: Schema.Json }

export const PostJukeboxControlRequestFormUrlEncoded = Schema.Union([Schema.StructWithRest(Schema.Struct({ "action": Schema.Literals(["get", "status", "start", "stop", "clear", "shuffle"]).annotate({ "description": "The operation to perform. Must be one of: get, status (since 1.7.0), set (since 1.7.0), start, stop, skip, add, clear, remove, shuffle, setGain" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]), Schema.StructWithRest(Schema.Struct({ "action": Schema.Literal("remove").annotate({ "description": "'remove' action." }), "index": Schema.Number.annotate({ "description": "Zero-based index of the song to remove." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]), Schema.StructWithRest(Schema.Struct({ "action": Schema.Literal("skip").annotate({ "description": "'skip' action." }), "index": Schema.Number.annotate({ "description": "Zero-based index of the song to skip." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "(Since 1.7.0) Used by `skip`. Start playing this many seconds into the track." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]), Schema.StructWithRest(Schema.Struct({ "action": Schema.Literal("add").annotate({ "description": "'add' action." }), "id": Schema.Array(Schema.String).annotate({ "description": "ID of song to add to the jukebox playlist. Use multiple id parameters to add many songs in the same request. (set is similar to a clear followed by an add, but will not change the currently playing track.)" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]), Schema.StructWithRest(Schema.Struct({ "action": Schema.Literal("set").annotate({ "description": "'set' action." }), "id": Schema.Array(Schema.String).annotate({ "description": "ID of song to add to the jukebox playlist. Use multiple id parameters to add many songs in the same request. (set is similar to a clear followed by an add, but will not change the currently playing track.)" }) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))]), Schema.StructWithRest(Schema.Struct({ "action": Schema.Literal("setGain").annotate({ "description": "'setGain' action." }), "gain": Schema.Number.annotate({ "description": "Used by `setGain` to control the playback volume. A float value between 0.0 and 1.0.", "format": "float" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(1).annotate({ "expected": "a value less than or equal to 1" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])], { mode: "oneOf" })

export type PostJukeboxControl200 = JukeboxControlResponse

export const PostJukeboxControl200 = JukeboxControlResponse

export type Ping200 = SubsonicResponse

export const Ping200 = SubsonicResponse

export type PostPingRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostPingRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostPing200 = SubsonicResponse

export const PostPing200 = SubsonicResponse

export type RefreshPodcasts200 = SubsonicResponse

export const RefreshPodcasts200 = SubsonicResponse

export type PostRefreshPodcastsRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostRefreshPodcastsRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostRefreshPodcasts200 = SubsonicResponse

export const PostRefreshPodcasts200 = SubsonicResponse

export type ReportPlaybackQuery = { readonly "mediaId": string, readonly "mediaType": "song" | "podcast", readonly "positionMs": number, readonly "state": "starting" | "playing" | "paused" | "stopped", readonly "playbackRate"?: number, readonly "ignoreScrobble"?: boolean }

export const ReportPlaybackQuery = Schema.Struct({ "mediaId": Schema.String, "mediaType": Schema.Literals(["song", "podcast"]), "positionMs": Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "state": Schema.Literals(["starting", "playing", "paused", "stopped"]), "playbackRate": Schema.optionalKey(Schema.Number.annotate({ "default": 1, "format": "float" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "ignoreScrobble": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })) })

export type ReportPlayback200 = SubsonicResponse

export const ReportPlayback200 = SubsonicResponse

export type PostReportPlaybackRequestFormUrlEncoded = { readonly "mediaId": string, readonly "mediaType": "song" | "podcast", readonly "positionMs": number, readonly "state": "starting" | "playing" | "paused" | "stopped", readonly "playbackRate"?: number, readonly "ignoreScrobble"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostReportPlaybackRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "mediaId": Schema.String.annotate({ "description": "TThe ID of the media." }), "mediaType": Schema.Literals(["song", "podcast"]).annotate({ "description": "The type of the media." }), "positionMs": Schema.Number.annotate({ "description": "The playback position in milliseconds." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "state": Schema.Literals(["starting", "playing", "paused", "stopped"]).annotate({ "description": "Playback state." }), "playbackRate": Schema.optionalKey(Schema.Number.annotate({ "description": "Playback speed multiplier.", "default": 1, "format": "float" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "ignoreScrobble": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If true, server should only update now-playing display/state and should not trigger scrobble/playcount side effects.", "default": false })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostReportPlayback200 = SubsonicResponse

export const PostReportPlayback200 = SubsonicResponse

export type SavePlayQueueQuery = { readonly "id"?: string, readonly "current"?: string, readonly "position"?: number }

export const SavePlayQueueQuery = Schema.Struct({ "id": Schema.optionalKey(Schema.String), "current": Schema.optionalKey(Schema.String), "position": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type SavePlayQueue200 = SubsonicResponse

export const SavePlayQueue200 = SubsonicResponse

export type PostSavePlayQueueRequestFormUrlEncoded = { readonly "id"?: string, readonly "current"?: string, readonly "position"?: number } & { readonly [x: string]: Schema.Json }

export const PostSavePlayQueueRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "ID of a song in the play queue. Use one id parameter for each song in the play queue. Specify no IDs to clear" })), "current": Schema.optionalKey(Schema.String.annotate({ "description": "The ID of the current playing song. This is required if one or mode IDs is provided" })), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "The position in milliseconds within the currently playing song." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSavePlayQueue200 = SubsonicResponse

export const PostSavePlayQueue200 = SubsonicResponse

export type SavePlayQueueByIndexQuery = { readonly "id"?: string, readonly "currentIndex"?: number, readonly "position"?: number }

export const SavePlayQueueByIndexQuery = Schema.Struct({ "id": Schema.optionalKey(Schema.String), "currentIndex": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "position": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type SavePlayQueueByIndex200 = SubsonicResponse

export const SavePlayQueueByIndex200 = SubsonicResponse

export type PostSavePlayQueueByIndexRequestFormUrlEncoded = { readonly "id"?: string, readonly "currentIndex"?: string, readonly "position"?: number } & { readonly [x: string]: Schema.Json }

export const PostSavePlayQueueByIndexRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "ID of a song in the play queue. Use one id parameter for each song in the play queue. Specify no IDs to clear" })), "currentIndex": Schema.optionalKey(Schema.String.annotate({ "description": "The index of the current playing song. This is required if one or more IDs is provided." })), "position": Schema.optionalKey(Schema.Number.annotate({ "description": "The position in milliseconds within the currently playing song." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSavePlayQueueByIndex200 = SubsonicResponse

export const PostSavePlayQueueByIndex200 = SubsonicResponse

export type ScrobbleQuery = { readonly "id": string, readonly "time"?: number, readonly "submission"?: boolean }

export const ScrobbleQuery = Schema.Struct({ "id": Schema.String, "time": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "submission": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })) })

export type Scrobble200 = SubsonicResponse

export const Scrobble200 = SubsonicResponse

export type PostScrobbleRequestFormUrlEncoded = { readonly "id": string, readonly "time"?: number, readonly "submission"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostScrobbleRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the file to scrobble." }), "time": Schema.optionalKey(Schema.Number.annotate({ "description": "(Since 1.8.0) The time (in milliseconds since 1 Jan 1970) at which the song was listened to." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "submission": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether this is a “submission” or a “now playing” notification.", "default": true })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostScrobble200 = SubsonicResponse

export const PostScrobble200 = SubsonicResponse

export type SearchQuery = { readonly "artist"?: string, readonly "album"?: string, readonly "title"?: string, readonly "any"?: boolean, readonly "count"?: number, readonly "offset"?: number, readonly "newerThan"?: number }

export const SearchQuery = Schema.Struct({ "artist": Schema.optionalKey(Schema.String), "album": Schema.optionalKey(Schema.String), "title": Schema.optionalKey(Schema.String), "any": Schema.optionalKey(Schema.Boolean), "count": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "newerThan": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type Search200 = SearchResponse

export const Search200 = SearchResponse

export type PostSearchRequestFormUrlEncoded = { readonly "artist"?: string, readonly "album"?: string, readonly "title"?: string, readonly "any"?: boolean, readonly "count"?: number, readonly "offset"?: number, readonly "newerThan"?: number } & { readonly [x: string]: Schema.Json }

export const PostSearchRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "artist": Schema.optionalKey(Schema.String.annotate({ "description": "Artist to search for." })), "album": Schema.optionalKey(Schema.String.annotate({ "description": "Album to search for." })), "title": Schema.optionalKey(Schema.String.annotate({ "description": "Song title to search for." })), "any": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Searches all fields.", "default": false })), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of results to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "offset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "newerThan": Schema.optionalKey(Schema.Number.annotate({ "description": "Only return matches that are newer than this. Given as milliseconds since 1970." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSearch200 = SearchResponse

export const PostSearch200 = SearchResponse

export type Search2Query = { readonly "query": string, readonly "artistCount"?: number, readonly "artistOffset"?: number, readonly "albumCount"?: number, readonly "albumOffset"?: number, readonly "songCount"?: number, readonly "songOffset"?: number, readonly "musicFolderId"?: string }

export const Search2Query = Schema.Struct({ "query": Schema.String, "artistCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "artistOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String) })

export type Search2200 = Search2Response

export const Search2200 = Search2Response

export type PostSearch2RequestFormUrlEncoded = { readonly "query": string, readonly "artistCount"?: number, readonly "artistOffset"?: number, readonly "albumCount"?: number, readonly "albumOffset"?: number, readonly "songCount"?: number, readonly "songOffset"?: number, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostSearch2RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "query": Schema.String.annotate({ "description": "Search query." }), "artistCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of artists to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "artistOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for artists. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of albums to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for albums. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of songs to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for songs. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.12.0) Only return albums in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSearch2200 = Search2Response

export const PostSearch2200 = Search2Response

export type Search3Query = { readonly "query": string, readonly "artistCount"?: number, readonly "artistOffset"?: number, readonly "albumCount"?: number, readonly "albumOffset"?: number, readonly "songCount"?: number, readonly "songOffset"?: number, readonly "musicFolderId"?: string }

export const Search3Query = Schema.Struct({ "query": Schema.String, "artistCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "artistOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songCount": Schema.optionalKey(Schema.Number.annotate({ "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songOffset": Schema.optionalKey(Schema.Number.annotate({ "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String) })

export type Search3200 = Search3Response

export const Search3200 = Search3Response

export type PostSearch3RequestFormUrlEncoded = { readonly "query": string, readonly "artistCount"?: number, readonly "artistOffset"?: number, readonly "albumCount"?: number, readonly "albumOffset"?: number, readonly "songCount"?: number, readonly "songOffset"?: number, readonly "musicFolderId"?: string } & { readonly [x: string]: Schema.Json }

export const PostSearch3RequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "query": Schema.String.annotate({ "description": "Search query. Servers must support an empty query and return all the data to allow clients to properly access all the media information for offline sync." }), "artistCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of artists to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "artistOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for artists. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of albums to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "albumOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for albums. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Maximum number of songs to return.", "default": 20 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "songOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "Search result offset for songs. Used for paging.", "default": 0 }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "musicFolderId": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.12.0) Only return albums in the music folder with the given ID. See `getMusicFolders`." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSearch3200 = Search3Response

export const PostSearch3200 = Search3Response

export type SetRatingQuery = { readonly "id": string, readonly "rating": number }

export const SetRatingQuery = Schema.Struct({ "id": Schema.String, "rating": Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" })) })

export type SetRating200 = SubsonicResponse

export const SetRating200 = SubsonicResponse

export type PostSetRatingRequestFormUrlEncoded = { readonly "id": string, readonly "rating": number } & { readonly [x: string]: Schema.Json }

export const PostSetRatingRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the file (song) or folder (album/artist) to rate." }), "rating": Schema.Number.annotate({ "description": "The rating between 1 and 5 (inclusive), or 0 to remove the rating." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(5).annotate({ "expected": "a value less than or equal to 5" })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostSetRating200 = SubsonicResponse

export const PostSetRating200 = SubsonicResponse

export type StarQuery = { readonly "id"?: globalThis.ReadonlyArray<string>, readonly "albumId"?: globalThis.ReadonlyArray<string>, readonly "artistId"?: globalThis.ReadonlyArray<string> }

export const StarQuery = Schema.Struct({ "id": Schema.optionalKey(Schema.Array(Schema.String)), "albumId": Schema.optionalKey(Schema.Array(Schema.String)), "artistId": Schema.optionalKey(Schema.Array(Schema.String)) })

export type Star200 = SubsonicResponse

export const Star200 = SubsonicResponse

export type PostStarRequestFormUrlEncoded = { readonly "id"?: globalThis.ReadonlyArray<string>, readonly "albumId"?: globalThis.ReadonlyArray<string>, readonly "artistId"?: globalThis.ReadonlyArray<string> } & { readonly [x: string]: Schema.Json }

export const PostStarRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The ID of the file (song) or folder (album/artist) to star. Multiple parameters allowed." })), "albumId": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The ID of an album to star. Use this rather than `id` if the client accesses the media collection according to ID3 tags rather than file structure. Multiple parameters allowed." })), "artistId": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The ID of an artist to star. Use this rather than `id` if the client accesses the media collection according to ID3 tags rather than file structure. Multiple parameters allowed." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostStar200 = SubsonicResponse

export const PostStar200 = SubsonicResponse

export type StartScan200 = StartScanResponse

export const StartScan200 = StartScanResponse

export type PostStartScanRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostStartScanRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostStartScan200 = StartScanResponse

export const PostStartScan200 = StartScanResponse

export type StreamQuery = { readonly "id": string, readonly "maxBitRate"?: number, readonly "format"?: string, readonly "timeOffset"?: number, readonly "size"?: string, readonly "estimateContentLength"?: boolean, readonly "converted"?: boolean }

export const StreamQuery = Schema.Struct({ "id": Schema.String, "maxBitRate": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "format": Schema.optionalKey(Schema.String), "timeOffset": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "size": Schema.optionalKey(Schema.String.check(Schema.isPattern(new globalThis.RegExp("^[0-9]+x[0-9]+$", "u")).annotate({ "expected": "a string matching the RegExp ^[0-9]+x[0-9]+$" }))), "estimateContentLength": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "converted": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })) })

export type Stream200ApplicationBinary = globalThis.Uint8Array

export const Stream200ApplicationBinary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type PostStreamRequestFormUrlEncoded = { readonly "id": string, readonly "maxBitRate"?: number, readonly "format"?: string, readonly "timeOffset"?: number, readonly "size"?: string, readonly "estimateContentLength"?: boolean, readonly "converted"?: boolean } & { readonly [x: string]: Schema.Json }

export const PostStreamRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "A string which uniquely identifies the file to stream. Obtained by calls to getMusicDirectory." }), "maxBitRate": Schema.optionalKey(Schema.Number.annotate({ "description": "(Since 1.2.0) If specified, the server will attempt to limit the bitrate to this value, in kilobits per second. If set to zero, no limit is imposed." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "format": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.6.0) Specifies the preferred target format (e.g., “mp3” or “flv”) in case there are multiple applicable transcodings. Starting with 1.9.0 you can use the special value “raw” to disable transcoding." })), "timeOffset": Schema.optionalKey(Schema.Number.annotate({ "description": "By default only applicable to video streaming. If specified, start streaming at the given offset (in seconds) into the media. The `Transcode Offset` extension enables the parameter to music too." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "size": Schema.optionalKey(Schema.String.annotate({ "description": "(Since 1.6.0) Only applicable to video streaming. Requested video size specified as WxH, for instance “640x480”." }).check(Schema.isPattern(new globalThis.RegExp("^[0-9]+x[0-9]+$", "u")).annotate({ "expected": "a string matching the RegExp ^[0-9]+x[0-9]+$" }))), "estimateContentLength": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.8.0). If set to “true”, the Content-Length HTTP header will be set to an estimated value for transcoded or downsampled media.", "default": false })), "converted": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.14.0) Only applicable to video streaming. Servers can optimize videos for streaming by converting them to MP4. If a conversion exists for the video in question, then setting this parameter to “true” will cause the converted video to be returned instead of the original.", "default": false })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostStream200ApplicationBinary = globalThis.Uint8Array

export const PostStream200ApplicationBinary = Schema.Uint8Array.annotate({ "expected": "Uint8Array" })

export type TokenInfo200 = GetTokenInfoResponse

export const TokenInfo200 = GetTokenInfoResponse

export type PostTokenInfoRequestFormUrlEncoded = { readonly [x: string]: Schema.Json }

export const PostTokenInfoRequestFormUrlEncoded = Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))

export type PostTokenInfo200 = GetTokenInfoResponse

export const PostTokenInfo200 = GetTokenInfoResponse

export type UnstarQuery = { readonly "id"?: globalThis.ReadonlyArray<string>, readonly "albumId"?: globalThis.ReadonlyArray<string>, readonly "artistId"?: globalThis.ReadonlyArray<string> }

export const UnstarQuery = Schema.Struct({ "id": Schema.optionalKey(Schema.Array(Schema.String)), "albumId": Schema.optionalKey(Schema.Array(Schema.String)), "artistId": Schema.optionalKey(Schema.Array(Schema.String)) })

export type Unstar200 = SubsonicResponse

export const Unstar200 = SubsonicResponse

export type PostUnstarRequestFormUrlEncoded = { readonly "id"?: Schema.Json, readonly "albumId"?: Schema.Json, readonly "artistId"?: Schema.Json } & { readonly [x: string]: Schema.Json }

export const PostUnstarRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "The ID of the file (song) or folder (album/artist) to unstar. Multiple parameters allowed." })), "albumId": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "The ID of an album to unstar. Use this rather than `id` if the client accesses the media collection according to ID3 tags rather than file structure. Multiple parameters allowed." })), "artistId": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "The ID of an artist to unstar. Use this rather than `id` if the client accesses the media collection according to ID3 tags rather than file structure. Multiple parameters allowed." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostUnstar200 = SubsonicResponse

export const PostUnstar200 = SubsonicResponse

export type UpdateInternetRadioStationQuery = { readonly "id": string, readonly "streamUrl": string, readonly "name": string, readonly "homepageUrl"?: string }

export const UpdateInternetRadioStationQuery = Schema.Struct({ "id": Schema.String, "streamUrl": Schema.String, "name": Schema.String, "homepageUrl": Schema.optionalKey(Schema.String) })

export type UpdateInternetRadioStation200 = SubsonicResponse

export const UpdateInternetRadioStation200 = SubsonicResponse

export type PostUpdateInternetRadioStationRequestFormUrlEncoded = { readonly "id": string, readonly "streamUrl": string, readonly "name": string, readonly "homepageUrl"?: string } & { readonly [x: string]: Schema.Json }

export const PostUpdateInternetRadioStationRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "The ID of the station." }), "streamUrl": Schema.String.annotate({ "description": "The stream URL for the station." }), "name": Schema.String.annotate({ "description": "The user-defined name for the station." }), "homepageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "The home page URL for the station." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostUpdateInternetRadioStation200 = SubsonicResponse

export const PostUpdateInternetRadioStation200 = SubsonicResponse

export type UpdatePlaylistQuery = { readonly "playlistId": string, readonly "name"?: string, readonly "comment"?: string, readonly "public"?: boolean, readonly "songIdToAdd"?: globalThis.ReadonlyArray<string>, readonly "songIndexToRemove"?: globalThis.ReadonlyArray<number> }

export const UpdatePlaylistQuery = Schema.Struct({ "playlistId": Schema.String, "name": Schema.optionalKey(Schema.String), "comment": Schema.optionalKey(Schema.String), "public": Schema.optionalKey(Schema.Boolean), "songIdToAdd": Schema.optionalKey(Schema.Array(Schema.String)), "songIndexToRemove": Schema.optionalKey(Schema.Array(Schema.Int)) })

export type UpdatePlaylist200 = SubsonicResponse

export const UpdatePlaylist200 = SubsonicResponse

export type PostUpdatePlaylistRequestFormUrlEncoded = { readonly "playlistId": string, readonly "name"?: string, readonly "comment"?: string, readonly "public"?: boolean, readonly "songIdToAdd"?: globalThis.ReadonlyArray<string>, readonly "songIndexToRemove"?: globalThis.ReadonlyArray<number> } & { readonly [x: string]: Schema.Json }

export const PostUpdatePlaylistRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "playlistId": Schema.String.annotate({ "description": "The playlist ID." }), "name": Schema.optionalKey(Schema.String.annotate({ "description": "The human-readable name of the playlist." })), "comment": Schema.optionalKey(Schema.String.annotate({ "description": "The playlist comment." })), "public": Schema.optionalKey(Schema.Boolean.annotate({ "description": "`true` if the playlist should be visible to all users, `false` otherwise." })), "songIdToAdd": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "Add this song with this ID to the playlist. Multiple parameters allowed." })), "songIndexToRemove": Schema.optionalKey(Schema.Array(Schema.Int).annotate({ "description": "Remove the song at this position in the playlist. Multiple parameters allowed." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostUpdatePlaylist200 = SubsonicResponse

export const PostUpdatePlaylist200 = SubsonicResponse

export type UpdateShareQuery = { readonly "id": string, readonly "description"?: string, readonly "expires"?: number }

export const UpdateShareQuery = Schema.Struct({ "id": Schema.String, "description": Schema.optionalKey(Schema.String), "expires": Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) })

export type UpdateShare200 = SubsonicResponse

export const UpdateShare200 = SubsonicResponse

export type PostUpdateShareRequestFormUrlEncoded = { readonly "id": string, readonly "description"?: string, readonly "expires"?: number } & { readonly [x: string]: Schema.Json }

export const PostUpdateShareRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "id": Schema.String.annotate({ "description": "ID of the share to update." }), "description": Schema.optionalKey(Schema.String.annotate({ "description": "A user-defined description that will be displayed to people visiting the shared media." })), "expires": Schema.optionalKey(Schema.Number.annotate({ "description": "The time at which the share expires. Given as milliseconds since 1970, or zero to remove the expiration." }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostUpdateShare200 = SubsonicResponse

export const PostUpdateShare200 = SubsonicResponse

export type UpdateUserQuery = { readonly "username": string, readonly "password": string, readonly "email"?: string, readonly "ldapAuthenticated"?: boolean, readonly "adminRole"?: boolean, readonly "settingsRole"?: boolean, readonly "streamRole"?: boolean, readonly "jukeboxRole"?: boolean, readonly "downloadRole"?: boolean, readonly "uploadRole"?: boolean, readonly "coverArtRole"?: boolean, readonly "commentRole"?: boolean, readonly "podcastRole"?: boolean, readonly "shareRole"?: boolean, readonly "videoConversionRole"?: boolean, readonly "musicFolderId"?: globalThis.ReadonlyArray<string>, readonly "maxBitRate"?: 0 | 32 | 40 | 48 | 56 | 64 | 80 | 96 | 112 | 128 | 160 | 192 | 224 | 256 | 320 }

export const UpdateUserQuery = Schema.Struct({ "username": Schema.String, "password": Schema.String, "email": Schema.optionalKey(Schema.String), "ldapAuthenticated": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "adminRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "settingsRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })), "streamRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": true })), "jukeboxRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "downloadRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "uploadRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "coverArtRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "commentRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "podcastRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "shareRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "videoConversionRole": Schema.optionalKey(Schema.Boolean.annotate({ "default": false })), "musicFolderId": Schema.optionalKey(Schema.Array(Schema.String)), "maxBitRate": Schema.optionalKey(Schema.Literals([0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320])) })

export type UpdateUser200 = SubsonicResponse

export const UpdateUser200 = SubsonicResponse

export type PostUpdateUserRequestFormUrlEncoded = { readonly "username": string, readonly "password": string, readonly "email"?: string, readonly "ldapAuthenticated"?: boolean, readonly "adminRole"?: boolean, readonly "settingsRole"?: boolean, readonly "streamRole"?: boolean, readonly "jukeboxRole"?: boolean, readonly "downloadRole"?: boolean, readonly "uploadRole"?: boolean, readonly "coverArtRole"?: boolean, readonly "commentRole"?: boolean, readonly "podcastRole"?: boolean, readonly "shareRole"?: boolean, readonly "videoConversionRole"?: boolean, readonly "musicFolderId"?: globalThis.ReadonlyArray<string>, readonly "maxBitRate"?: 0 | 32 | 40 | 48 | 56 | 64 | 80 | 96 | 112 | 128 | 160 | 192 | 224 | 256 | 320 } & { readonly [x: string]: Schema.Json }

export const PostUpdateUserRequestFormUrlEncoded = Schema.StructWithRest(Schema.Struct({ "username": Schema.String.annotate({ "description": "The name of the user." }), "password": Schema.String.annotate({ "description": "The password of the user, either in clear text or hex-encoded." }), "email": Schema.optionalKey(Schema.String.annotate({ "description": "The email address of the user." })), "ldapAuthenticated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is authenticated in LDAP.", "default": false })), "adminRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is an administrator.", "default": false })), "settingsRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to change personal settings and password.", "default": true })), "streamRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to play files.", "default": true })), "jukeboxRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to play files in jukebox mode.", "default": false })), "downloadRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to download files.", "default": false })), "uploadRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to upload files.", "default": false })), "coverArtRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to change cover art and tags.", "default": false })), "commentRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to create and edit comments and ratings.", "default": false })), "podcastRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to administrate Podcasts.", "default": false })), "shareRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Whether the user is allowed to share files with anyone.", "default": false })), "videoConversionRole": Schema.optionalKey(Schema.Boolean.annotate({ "description": "(Since 1.15.0) Whether the user is allowed to start video conversions.", "default": false })), "musicFolderId": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "(Since 1.12.0) IDs of the music folders the user is allowed access to. Include the parameter once for each folder." })), "maxBitRate": Schema.optionalKey(Schema.Literals([0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]).annotate({ "description": "(Since 1.13.0) The maximum bit rate (in Kbps) for the user. Audio streams of higher bit rates are automatically downsampled to this bit rate. Legal values: 0 (no limit), 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320." })) }), [Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))])

export type PostUpdateUser200 = SubsonicResponse

export const PostUpdateUser200 = SubsonicResponse

export const ApiKeyAuthSecurity = HttpApiSecurity.apiKey({ key: "apiKey", in: "query" }).pipe(HttpApiSecurity.annotate(OpenApi.Description, "[OS] An API key used for authentication. If specified, `p`, `t`, `s` nor `u` can be specified."))

export const UsernameSecurity = HttpApiSecurity.apiKey({ key: "u", in: "query" }).pipe(HttpApiSecurity.annotate(OpenApi.Description, "The username."))

export const LegacyPasswordSecurity = HttpApiSecurity.apiKey({ key: "p", in: "query" }).pipe(HttpApiSecurity.annotate(OpenApi.Description, "The password, either in clear text or hex-encoded with a “enc:” prefix. Since 1.13.0 this should only be used for testing purposes. `u` must be specified."))

export const TokenSecurity = HttpApiSecurity.apiKey({ key: "t", in: "query" }).pipe(HttpApiSecurity.annotate(OpenApi.Description, "(Since 1.13.0) The authentication token computed as md5(password + salt). `u` and `s` must be specified. See https://opensubsonic.github.io/docs/api-reference/#authentication for details."))

export const SaltSecurity = HttpApiSecurity.apiKey({ key: "s", in: "query" }).pipe(HttpApiSecurity.annotate(OpenApi.Description, "(Since 1.13.0) A random string (“salt”) used as input for computing the password hash. `u` and `t` must be specified. See https://opensubsonic.github.io/docs/api-reference/#authentication for details."))

export const ProtocolVersionSecurity = HttpApiSecurity.apiKey({ key: "v", in: "query" }).pipe(HttpApiSecurity.annotate(OpenApi.Description, "The protocol version implemented by the client, i.e., the version of the subsonic-rest-api.xsd schema used (see below)."))

export const ClientNameSecurity = HttpApiSecurity.apiKey({ key: "c", in: "query" }).pipe(HttpApiSecurity.annotate(OpenApi.Description, "A unique string identifying the client application."))

export const FormatSecurity = HttpApiSecurity.apiKey({ key: "f", in: "query" }).pipe(HttpApiSecurity.annotate(OpenApi.Description, "The response format. Must be 'xml' or 'json'. For the purposes of this document, only `json` is allowed."))

class ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware extends HttpApiMiddleware.Service<ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware>()("apiKeyAuth & clientName & format & protocolVersion security") {}

class ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware extends HttpApiMiddleware.Service<ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware>()("clientName & format & legacyPassword & protocolVersion & username security") {}

class ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware extends HttpApiMiddleware.Service<ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware>()("clientName & format & protocolVersion & salt & token & username security") {}

class ChatGroup extends HttpApiGroup.make("Chat")
  .add(HttpApiEndpoint.get("getAddChatMessage", "/rest/addChatMessage", { query: GetAddChatMessageQuery, success: GetAddChatMessage200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getAddChatMessage")
      .annotate(OpenApi.Summary, "Adds a message to the chat log.")
      .annotate(OpenApi.Description, "Adds a message to the chat log.")
      .annotate(OpenApi.ExternalDocs, {"description":"addChatMessage","url":"https://opensubsonic.github.io/docs/endpoints/addchatmessage/"}), 
    HttpApiEndpoint.post("postAddChatMessage", "/rest/addChatMessage", { payload: PostAddChatMessageRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostAddChatMessage200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postAddChatMessage")
      .annotate(OpenApi.Summary, "Adds a message to the chat log.")
      .annotate(OpenApi.Description, "Adds a message to the chat log.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"addChatMessage","url":"https://opensubsonic.github.io/docs/endpoints/addchatmessage/"}), 
    HttpApiEndpoint.get("getChatMessages", "/rest/getChatMessages", { success: GetChatMessages200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getChatMessages")
      .annotate(OpenApi.Summary, "Returns the current visible (non-expired) chat messages.")
      .annotate(OpenApi.Description, "Returns the current visible (non-expired) chat messages.")
      .annotate(OpenApi.ExternalDocs, {"description":"getChatMessages","url":"https://opensubsonic.github.io/docs/endpoints/getchatmessages/"}), 
    HttpApiEndpoint.post("postGetChatMessages", "/rest/getChatMessages", { payload: [HttpApiSchema.NoContent, PostGetChatMessagesRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetChatMessages200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetChatMessages")
      .annotate(OpenApi.Summary, "Returns the current visible (non-expired) chat messages.")
      .annotate(OpenApi.Description, "Returns the current visible (non-expired) chat messages.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getChatMessages","url":"https://opensubsonic.github.io/docs/endpoints/getchatmessages/"})) {}

class UserManagementGroup extends HttpApiGroup.make("User Management")
  .add(HttpApiEndpoint.get("changePassword", "/rest/changePassword", { query: ChangePasswordQuery, success: ChangePassword200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "changePassword")
      .annotate(OpenApi.Summary, "Changes the password of an existing user on the server.")
      .annotate(OpenApi.Description, "Changes the password of an existing user on the server, using the following parameters. You can only change your own password unless you have admin privileges.")
      .annotate(OpenApi.ExternalDocs, {"description":"changePassword","url":"https://opensubsonic.github.io/docs/endpoints/changepassword/"}), 
    HttpApiEndpoint.post("postChangePassword", "/rest/changePassword", { payload: PostChangePasswordRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostChangePassword200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postChangePassword")
      .annotate(OpenApi.Summary, "Changes the password of an existing user on the server.")
      .annotate(OpenApi.Description, "Changes the password of an existing user on the server, using the following parameters. You can only change your own password unless you have admin privileges.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"changePassword","url":"https://opensubsonic.github.io/docs/endpoints/changepassword/"}), 
    HttpApiEndpoint.get("createUser", "/rest/createUser", { query: CreateUserQuery, success: CreateUser200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "createUser")
      .annotate(OpenApi.Summary, "Creates a new user on the server.")
      .annotate(OpenApi.Description, "Creates a new user on the server.")
      .annotate(OpenApi.ExternalDocs, {"description":"createUser","url":"https://opensubsonic.github.io/docs/endpoints/createuser/"}), 
    HttpApiEndpoint.post("postCreateUser", "/rest/createUser", { payload: PostCreateUserRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostCreateUser200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postCreateUser")
      .annotate(OpenApi.Summary, "Creates a new user on the server.")
      .annotate(OpenApi.Description, "Creates a new user on the server.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"createUser","url":"https://opensubsonic.github.io/docs/endpoints/createuser/"}), 
    HttpApiEndpoint.get("deleteUser", "/rest/deleteUser", { query: DeleteUserQuery, success: DeleteUser200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "deleteUser")
      .annotate(OpenApi.Summary, "Deletes an existing user on the server.")
      .annotate(OpenApi.Description, "Deletes an existing user on the server.")
      .annotate(OpenApi.ExternalDocs, {"description":"deleteUser","url":"https://opensubsonic.github.io/docs/endpoints/deleteuser/"}), 
    HttpApiEndpoint.post("postDeleteUser", "/rest/deleteUser", { payload: PostDeleteUserRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostDeleteUser200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postDeleteUser")
      .annotate(OpenApi.Summary, "Deletes an existing user on the server.")
      .annotate(OpenApi.Description, "Deletes an existing user on the server.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"deleteUser","url":"https://opensubsonic.github.io/docs/endpoints/deleteuser/"}), 
    HttpApiEndpoint.get("getUser", "/rest/getUser", { query: GetUserQuery, success: GetUser200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getUser")
      .annotate(OpenApi.Summary, "Get details about a given user, including which authorization roles and folder access it has.")
      .annotate(OpenApi.Description, "Get details about a given user, including which authorization roles and folder access it has. Can be used to enable/disable certain features in the client, such as jukebox control.")
      .annotate(OpenApi.ExternalDocs, {"description":"getUser","url":"https://opensubsonic.github.io/docs/endpoints/getuser/"}), 
    HttpApiEndpoint.post("postGetUser", "/rest/getUser", { payload: PostGetUserRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetUser200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetUser")
      .annotate(OpenApi.Summary, "Get details about a given user, including which authorization roles and folder access it has.")
      .annotate(OpenApi.Description, "Get details about a given user, including which authorization roles and folder access it has. Can be used to enable/disable certain features in the client, such as jukebox control.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getUser","url":"https://opensubsonic.github.io/docs/endpoints/getuser/"}), 
    HttpApiEndpoint.get("getUsers", "/rest/getUsers", { success: GetUsers200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getUsers")
      .annotate(OpenApi.Summary, "Get details about all users, including which authorization roles and folder access they have")
      .annotate(OpenApi.Description, "Get details about all users, including which authorization roles and folder access they have. Only users with admin privileges are allowed to call this method.")
      .annotate(OpenApi.ExternalDocs, {"description":"getUsers","url":"https://opensubsonic.github.io/docs/endpoints/getusers/"}), 
    HttpApiEndpoint.post("postGetUsers", "/rest/getUsers", { payload: [HttpApiSchema.NoContent, PostGetUsersRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetUsers200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetUsers")
      .annotate(OpenApi.Summary, "Get details about all users, including which authorization roles and folder access they have")
      .annotate(OpenApi.Description, "Get details about all users, including which authorization roles and folder access they have. Only users with admin privileges are allowed to call this method.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getUsers","url":"https://opensubsonic.github.io/docs/endpoints/getusers/"}), 
    HttpApiEndpoint.get("updateUser", "/rest/updateUser", { query: UpdateUserQuery, success: UpdateUser200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "updateUser")
      .annotate(OpenApi.Summary, "Modifies an existing user on the server.")
      .annotate(OpenApi.Description, "Modifies an existing user on the server.")
      .annotate(OpenApi.ExternalDocs, {"description":"updateUser","url":"https://opensubsonic.github.io/docs/endpoints/updateuser/"}), 
    HttpApiEndpoint.post("postUpdateUser", "/rest/updateUser", { payload: PostUpdateUserRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostUpdateUser200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postUpdateUser")
      .annotate(OpenApi.Summary, "Modifies an existing user on the server.")
      .annotate(OpenApi.Description, "Modifies an existing user on the server.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")) {}

class BookmarksGroup extends HttpApiGroup.make("Bookmarks")
  .add(HttpApiEndpoint.get("createBookmark", "/rest/createBookmark", { query: CreateBookmarkQuery, success: CreateBookmark200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "createBookmark")
      .annotate(OpenApi.Summary, "Creates or updates a bookmark.")
      .annotate(OpenApi.Description, "Creates or updates a bookmark (a position within a media file). Bookmarks are personal and not visible to other users.")
      .annotate(OpenApi.ExternalDocs, {"description":"createBookmark","url":"https://opensubsonic.github.io/docs/endpoints/createbookmark/"}), 
    HttpApiEndpoint.post("postCreateBookmark", "/rest/createBookmark", { payload: PostCreateBookmarkRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostCreateBookmark200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postCreateBookmark")
      .annotate(OpenApi.Summary, "Creates or updates a bookmark.")
      .annotate(OpenApi.Description, "Creates or updates a bookmark (a position within a media file). Bookmarks are personal and not visible to other users.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"createBookmark","url":"https://opensubsonic.github.io/docs/endpoints/createbookmark/"}), 
    HttpApiEndpoint.get("deleteBookmark", "/rest/deleteBookmark", { query: DeleteBookmarkQuery, success: DeleteBookmark200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "deleteBookmark")
      .annotate(OpenApi.Summary, "Deletes a bookmark.")
      .annotate(OpenApi.Description, "Deletes a bookmark (a position within a media file). Bookmarks are personal and not visible to other users.")
      .annotate(OpenApi.ExternalDocs, {"description":"deleteBookmark","url":"https://opensubsonic.github.io/docs/endpoints/deletebookmark/"}), 
    HttpApiEndpoint.post("postDeleteBookmark", "/rest/deleteBookmark", { payload: PostDeleteBookmarkRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostDeleteBookmark200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postDeleteBookmark")
      .annotate(OpenApi.Summary, "Deletes a bookmark.")
      .annotate(OpenApi.Description, "Deletes a bookmark (a position within a media file). Bookmarks are personal and not visible to other users.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"deleteBookmark","url":"https://opensubsonic.github.io/docs/endpoints/deletebookmark/"}), 
    HttpApiEndpoint.get("getBookmarks", "/rest/getBookmarks", { success: GetBookmarks200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getBookmarks")
      .annotate(OpenApi.Summary, "Returns all bookmarks for this user.")
      .annotate(OpenApi.Description, "Returns all bookmarks for this user. A bookmark is a position within a certain media file.")
      .annotate(OpenApi.ExternalDocs, {"description":"getBookmarks","url":"https://opensubsonic.github.io/docs/endpoints/getbookmarks/"}), 
    HttpApiEndpoint.post("postGetBookmarks", "/rest/getBookmarks", { payload: [HttpApiSchema.NoContent, PostGetBookmarksRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetBookmarks200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetBookmarks")
      .annotate(OpenApi.Summary, "Returns all bookmarks for this user.")
      .annotate(OpenApi.Description, "Returns all bookmarks for this user. A bookmark is a position within a certain media file.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getBookmarks","url":"https://opensubsonic.github.io/docs/endpoints/getbookmarks/"}), 
    HttpApiEndpoint.get("getPlayQueue", "/rest/getPlayQueue", { success: GetPlayQueue200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getPlayQueue")
      .annotate(OpenApi.Summary, "Returns the state of the play queue for this user.")
      .annotate(OpenApi.Description, "Returns the state of the play queue for this user (as set by savePlayQueue). This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book).")
      .annotate(OpenApi.ExternalDocs, {"description":"getPlayQueue","url":"https://opensubsonic.github.io/docs/endpoints/getplayqueue/"}), 
    HttpApiEndpoint.post("postGetPlayQueue", "/rest/getPlayQueue", { payload: [HttpApiSchema.NoContent, PostGetPlayQueueRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetPlayQueue200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetPlayQueue")
      .annotate(OpenApi.Summary, "Returns the state of the play queue for this user.")
      .annotate(OpenApi.Description, "Returns the state of the play queue for this user (as set by savePlayQueue). This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book).\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getPlayQueue","url":"https://opensubsonic.github.io/docs/endpoints/getplayqueue/"}), 
    HttpApiEndpoint.get("getPlayQueueByIndex", "/rest/getPlayQueueByIndex", { success: GetPlayQueueByIndex200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getPlayQueueByIndex")
      .annotate(OpenApi.Summary, "Returns the state of the play queue for this user, using queue index.")
      .annotate(OpenApi.Description, "Returns the state of the play queue for this user (as set by savePlayQueue). This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book).")
      .annotate(OpenApi.ExternalDocs, {"description":"getPlayQueueByIndex","url":"https://opensubsonic.github.io/docs/endpoints/getplayqueuebyindex/"}), 
    HttpApiEndpoint.post("postGetPlayQueueByIndex", "/rest/getPlayQueueByIndex", { payload: [HttpApiSchema.NoContent, PostGetPlayQueueByIndexRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetPlayQueueByIndex200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetPlayQueueByIndex")
      .annotate(OpenApi.Summary, "Returns the state of the play queue for this user.")
      .annotate(OpenApi.Description, "Returns the state of the play queue for this user (as set by savePlayQueue). This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book).\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getPlayQueueByIndex","url":"https://opensubsonic.github.io/docs/endpoints/getplayqueuebyindex/"}), 
    HttpApiEndpoint.get("savePlayQueue", "/rest/savePlayQueue", { query: SavePlayQueueQuery, success: SavePlayQueue200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "savePlayQueue")
      .annotate(OpenApi.Summary, "Saves the state of the play queue for this user.")
      .annotate(OpenApi.Description, "Saves the state of the play queue for this user. This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book). `id` is optional. Send a call without any parameters to clear the currently saved queue.")
      .annotate(OpenApi.ExternalDocs, {"description":"savePlayQueue","url":"https://opensubsonic.github.io/docs/endpoints/saveplayqueue/"}), 
    HttpApiEndpoint.post("postSavePlayQueue", "/rest/savePlayQueue", { payload: [HttpApiSchema.NoContent, PostSavePlayQueueRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostSavePlayQueue200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postSavePlayQueue")
      .annotate(OpenApi.Summary, "Saves the state of the play queue for this user.")
      .annotate(OpenApi.Description, "Saves the state of the play queue for this user. This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book). `id` is optional. Send a call without any parameters to clear the currently saved queue.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)"), 
    HttpApiEndpoint.get("savePlayQueueByIndex", "/rest/savePlayQueueByIndex", { query: SavePlayQueueByIndexQuery, success: SavePlayQueueByIndex200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "savePlayQueueByIndex")
      .annotate(OpenApi.Summary, "Saves the state of the play queue for this user, using queue index.")
      .annotate(OpenApi.Description, "Saves the state of the play queue for this user. This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book). `id` is optional. Send a call without any parameters to clear the currently saved queue.")
      .annotate(OpenApi.ExternalDocs, {"description":"savePlayQueueByIndex","url":"https://opensubsonic.github.io/docs/endpoints/saveplayqueuebyindex/"}), 
    HttpApiEndpoint.post("postSavePlayQueueByIndex", "/rest/savePlayQueueByIndex", { payload: [HttpApiSchema.NoContent, PostSavePlayQueueByIndexRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostSavePlayQueueByIndex200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postSavePlayQueueByIndex")
      .annotate(OpenApi.Summary, "Saves the state of the play queue for this user.")
      .annotate(OpenApi.Description, "Saves the state of the play queue for this user. This includes the tracks in the play queue, the currently playing track, and the position within this track. Typically used to allow a user to move between different clients/apps while retaining the same play queue (for instance when listening to an audio book). `id` is optional. Send a call without any parameters to clear the currently saved queue.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")) {}

class InternetRadioGroup extends HttpApiGroup.make("Internet Radio")
  .add(HttpApiEndpoint.get("createInternetRadioStation", "/rest/createInternetRadioStation", { query: CreateInternetRadioStationQuery, success: CreateInternetRadioStation200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "createInternetRadioStation")
      .annotate(OpenApi.Summary, "Adds a new internet radio station.")
      .annotate(OpenApi.Description, "Adds a new internet radio station. Only users with admin privileges are allowed to call this method.")
      .annotate(OpenApi.ExternalDocs, {"description":"createInternetRadioStation","url":"https://opensubsonic.github.io/docs/endpoints/createinternetradiostation/"}), 
    HttpApiEndpoint.post("postCreateInternetRadioStation", "/rest/createInternetRadioStation", { payload: PostCreateInternetRadioStationRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostCreateInternetRadioStation200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postCreateInternetRadioStation")
      .annotate(OpenApi.Summary, "Adds a new internet radio station.")
      .annotate(OpenApi.Description, "Adds a new internet radio station. Only users with admin privileges are allowed to call this method.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"createInternetRadioStation","url":"https://opensubsonic.github.io/docs/endpoints/createinternetradiostation/"}), 
    HttpApiEndpoint.get("deleteInternetRadioStation", "/rest/deleteInternetRadioStation", { query: DeleteInternetRadioStationQuery, success: DeleteInternetRadioStation200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "deleteInternetRadioStation")
      .annotate(OpenApi.Summary, "Deletes an existing internet radio station.")
      .annotate(OpenApi.Description, "Deletes an existing internet radio station. Only users with admin privileges are allowed to call this method.")
      .annotate(OpenApi.ExternalDocs, {"description":"deleteInternetRadioStation","url":"https://opensubsonic.github.io/docs/endpoints/deleteinternetradiostation/"}), 
    HttpApiEndpoint.post("postDeleteInternetRadioStation", "/rest/deleteInternetRadioStation", { payload: PostDeleteInternetRadioStationRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostDeleteInternetRadioStation200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postDeleteInternetRadioStation")
      .annotate(OpenApi.Summary, "Deletes an existing internet radio station.")
      .annotate(OpenApi.Description, "Deletes an existing internet radio station. Only users with admin privileges are allowed to call this method.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"deleteInternetRadioStation","url":"https://opensubsonic.github.io/docs/endpoints/deleteinternetradiostation/"}), 
    HttpApiEndpoint.get("getInternetRadioStations", "/rest/getInternetRadioStations", { success: GetInternetRadioStations200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getInternetRadioStations")
      .annotate(OpenApi.Summary, "Returns all internet radio stations.")
      .annotate(OpenApi.Description, "Returns all internet radio stations. Takes no extra parameters.")
      .annotate(OpenApi.ExternalDocs, {"description":"getInternetRadioStations","url":"https://opensubsonic.github.io/docs/endpoints/getinternetradiostations/"}), 
    HttpApiEndpoint.post("postGetInternetRadioStations", "/rest/getInternetRadioStations", { payload: [HttpApiSchema.NoContent, PostGetInternetRadioStationsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetInternetRadioStations200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetInternetRadioStations")
      .annotate(OpenApi.Summary, "Returns all internet radio stations.")
      .annotate(OpenApi.Description, "Returns all internet radio stations. Takes no extra parameters.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getInternetRadioStations","url":"https://opensubsonic.github.io/docs/endpoints/getinternetradiostations/"}), 
    HttpApiEndpoint.get("updateInternetRadioStation", "/rest/updateInternetRadioStation", { query: UpdateInternetRadioStationQuery, success: UpdateInternetRadioStation200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "updateInternetRadioStation")
      .annotate(OpenApi.Summary, "Updates an existing internet radio station.")
      .annotate(OpenApi.Description, "Updates an existing internet radio station. Only users with admin privileges are allowed to call this method.")
      .annotate(OpenApi.ExternalDocs, {"description":"updateInternetRadioStation","url":"https://opensubsonic.github.io/docs/endpoints/updateinternetradiostation/"}), 
    HttpApiEndpoint.post("postUpdateInternetRadioStation", "/rest/updateInternetRadioStation", { payload: PostUpdateInternetRadioStationRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostUpdateInternetRadioStation200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postUpdateInternetRadioStation")
      .annotate(OpenApi.Summary, "Updates an existing internet radio station.")
      .annotate(OpenApi.Description, "Updates an existing internet radio station. Only users with admin privileges are allowed to call this method.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"updateInternetRadioStation","url":"https://opensubsonic.github.io/docs/endpoints/updateinternetradiostation/"})) {}

class PlaylistsGroup extends HttpApiGroup.make("Playlists")
  .add(HttpApiEndpoint.get("createPlaylist", "/rest/createPlaylist", { query: CreatePlaylistQuery, success: CreatePlaylist200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "createPlaylist")
      .annotate(OpenApi.Summary, "Creates (or updates) a playlist.")
      .annotate(OpenApi.Description, "Creates (or updates) a playlist.")
      .annotate(OpenApi.ExternalDocs, {"description":"createPlaylist","url":"https://opensubsonic.github.io/docs/endpoints/createplaylist/"}), 
    HttpApiEndpoint.post("postCreatePlaylist", "/rest/createPlaylist", { payload: PostCreatePlaylistRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostCreatePlaylist200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postCreatePlaylist")
      .annotate(OpenApi.Summary, "Creates (or updates) a playlist.")
      .annotate(OpenApi.Description, "Creates (or updates) a playlist.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"createPlaylist","url":"https://opensubsonic.github.io/docs/endpoints/createplaylist/"}), 
    HttpApiEndpoint.get("deletePlaylist", "/rest/deletePlaylist", { query: DeletePlaylistQuery, success: DeletePlaylist200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "deletePlaylist")
      .annotate(OpenApi.Summary, "Deletes a saved playlist.")
      .annotate(OpenApi.Description, "Deletes a saved playlist.")
      .annotate(OpenApi.ExternalDocs, {"description":"deletePlaylist","url":"https://opensubsonic.github.io/docs/endpoints/deleteplaylist/"}), 
    HttpApiEndpoint.post("postDeletePlaylist", "/rest/deletePlaylist", { payload: PostDeletePlaylistRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostDeletePlaylist200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postDeletePlaylist")
      .annotate(OpenApi.Summary, "Deletes a saved playlist.")
      .annotate(OpenApi.Description, "Deletes a saved playlist.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"deletePlaylist","url":"https://opensubsonic.github.io/docs/endpoints/deleteplaylist/"}), 
    HttpApiEndpoint.get("getPlaylist", "/rest/getPlaylist", { query: GetPlaylistQuery, success: GetPlaylist200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getPlaylist")
      .annotate(OpenApi.Summary, "Returns a listing of files in a saved playlist.")
      .annotate(OpenApi.Description, "Returns a listing of files in a saved playlist.")
      .annotate(OpenApi.ExternalDocs, {"description":"getPlaylist","url":"https://opensubsonic.github.io/docs/endpoints/getplaylist/"}), 
    HttpApiEndpoint.post("postGetPlaylist", "/rest/getPlaylist", { payload: PostGetPlaylistRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetPlaylist200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetPlaylist")
      .annotate(OpenApi.Summary, "Returns a listing of files in a saved playlist.")
      .annotate(OpenApi.Description, "Returns a listing of files in a saved playlist.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getPlaylist","url":"https://opensubsonic.github.io/docs/endpoints/getplaylist/"}), 
    HttpApiEndpoint.get("getPlaylists", "/rest/getPlaylists", { query: GetPlaylistsQuery, success: GetPlaylists200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getPlaylists")
      .annotate(OpenApi.Summary, "Returns all playlists a user is allowed to play.")
      .annotate(OpenApi.Description, "Returns all playlists a user is allowed to play.")
      .annotate(OpenApi.ExternalDocs, {"description":"getPlaylists","url":"https://opensubsonic.github.io/docs/endpoints/getplaylists/"}), 
    HttpApiEndpoint.post("postGetPlaylists", "/rest/getPlaylists", { payload: [HttpApiSchema.NoContent, PostGetPlaylistsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetPlaylists200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetPlaylists")
      .annotate(OpenApi.Summary, "Returns all playlists a user is allowed to play.")
      .annotate(OpenApi.Description, "Returns all playlists a user is allowed to play.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getPlaylists","url":"https://opensubsonic.github.io/docs/endpoints/getplaylists/"}), 
    HttpApiEndpoint.get("updatePlaylist", "/rest/updatePlaylist", { query: UpdatePlaylistQuery, success: UpdatePlaylist200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "updatePlaylist")
      .annotate(OpenApi.Summary, "Updates a playlist. Only the owner of a playlist is allowed to update it.")
      .annotate(OpenApi.Description, "Updates a playlist. Only the owner of a playlist is allowed to update it.")
      .annotate(OpenApi.ExternalDocs, {"description":"updatePlaylist","url":"https://opensubsonic.github.io/docs/endpoints/updateplaylist/"}), 
    HttpApiEndpoint.post("postUpdatePlaylist", "/rest/updatePlaylist", { payload: PostUpdatePlaylistRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostUpdatePlaylist200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postUpdatePlaylist")
      .annotate(OpenApi.Summary, "Updates a playlist. Only the owner of a playlist is allowed to update it.")
      .annotate(OpenApi.Description, "Updates a playlist. Only the owner of a playlist is allowed to update it.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"updatePlaylist","url":"https://opensubsonic.github.io/docs/endpoints/updateplaylist/"})) {}

class PodcastGroup extends HttpApiGroup.make("Podcast")
  .add(HttpApiEndpoint.get("createPodcastChannel", "/rest/createPodcastChannel", { query: CreatePodcastChannelQuery, success: CreatePodcastChannel200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "createPodcastChannel")
      .annotate(OpenApi.Summary, "Adds a new Podcast channel.")
      .annotate(OpenApi.Description, "Adds a new Podcast channel. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).")
      .annotate(OpenApi.ExternalDocs, {"description":"createPodcastChannel","url":"https://opensubsonic.github.io/docs/endpoints/createpodcastchannel/"}), 
    HttpApiEndpoint.post("postCreatePodcastChannel", "/rest/createPodcastChannel", { payload: PostCreatePodcastChannelRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostCreatePodcastChannel200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postCreatePodcastChannel")
      .annotate(OpenApi.Summary, "Adds a new Podcast channel.")
      .annotate(OpenApi.Description, "Adds a new Podcast channel. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"createPodcastChannel","url":"https://opensubsonic.github.io/docs/endpoints/createpodcastchannel/"}), 
    HttpApiEndpoint.get("deletePodcastChannel", "/rest/deletePodcastChannel", { query: DeletePodcastChannelQuery, success: DeletePodcastChannel200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "deletePodcastChannel")
      .annotate(OpenApi.Summary, "Deletes a Podcast channel.")
      .annotate(OpenApi.Description, "Deletes a Podcast channel. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).")
      .annotate(OpenApi.ExternalDocs, {"description":"deletePodcastChannel","url":"https://opensubsonic.github.io/docs/endpoints/deletepodcastchannel/"}), 
    HttpApiEndpoint.post("postDeletePodcastChannel", "/rest/deletePodcastChannel", { payload: PostDeletePodcastChannelRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostDeletePodcastChannel200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postDeletePodcastChannel")
      .annotate(OpenApi.Summary, "Deletes a Podcast channel.")
      .annotate(OpenApi.Description, "Deletes a Podcast channel. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"deletePodcastChannel","url":"https://opensubsonic.github.io/docs/endpoints/deletepodcastchannel/"}), 
    HttpApiEndpoint.get("deletePodcastEpisode", "/rest/deletePodcastEpisode", { query: DeletePodcastEpisodeQuery, success: DeletePodcastEpisode200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "deletePodcastEpisode")
      .annotate(OpenApi.Summary, "Deletes a Podcast episode.")
      .annotate(OpenApi.Description, "Deletes a Podcast episode. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).")
      .annotate(OpenApi.ExternalDocs, {"description":"deletePodcastEpisode","url":"https://opensubsonic.github.io/docs/endpoints/deletepodcastepisode/"}), 
    HttpApiEndpoint.post("postDeletePodcastEpisode", "/rest/deletePodcastEpisode", { payload: PostDeletePodcastEpisodeRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostDeletePodcastEpisode200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postDeletePodcastEpisode")
      .annotate(OpenApi.Summary, "Deletes a Podcast episode.")
      .annotate(OpenApi.Description, "Deletes a Podcast episode. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"deletePodcastEpisode","url":"https://opensubsonic.github.io/docs/endpoints/deletepodcastepisode/"}), 
    HttpApiEndpoint.get("downloadPodcastEpisode", "/rest/downloadPodcastEpisode", { query: DownloadPodcastEpisodeQuery, success: DownloadPodcastEpisode200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "downloadPodcastEpisode")
      .annotate(OpenApi.Summary, "Request the server to start downloading a given Podcast episode.")
      .annotate(OpenApi.Description, "Request the server to start downloading a given Podcast episode. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).")
      .annotate(OpenApi.ExternalDocs, {"description":"downloadPodcastEpisode","url":"https://opensubsonic.github.io/docs/endpoints/downloadpodcastepisode/"}), 
    HttpApiEndpoint.post("postDownloadPodcastEpisode", "/rest/downloadPodcastEpisode", { payload: PostDownloadPodcastEpisodeRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostDownloadPodcastEpisode200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postDownloadPodcastEpisode")
      .annotate(OpenApi.Summary, "Request the server to start downloading a given Podcast episode.")
      .annotate(OpenApi.Description, "Request the server to start downloading a given Podcast episode. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)"), 
    HttpApiEndpoint.get("getNewestPodcasts", "/rest/getNewestPodcasts", { query: GetNewestPodcastsQuery, success: GetNewestPodcasts200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getNewestPodcasts")
      .annotate(OpenApi.Summary, "Returns the most recently published Podcast episodes.")
      .annotate(OpenApi.Description, "Returns the most recently published Podcast episodes.")
      .annotate(OpenApi.ExternalDocs, {"description":"getNewestPodcasts","url":"https://opensubsonic.github.io/docs/endpoints/getnewestpodcasts/"}), 
    HttpApiEndpoint.post("postGetNewestPodcasts", "/rest/getNewestPodcasts", { payload: [HttpApiSchema.NoContent, PostGetNewestPodcastsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetNewestPodcasts200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetNewestPodcasts")
      .annotate(OpenApi.Summary, "Returns the most recently published Podcast episodes.")
      .annotate(OpenApi.Description, "Returns the most recently published Podcast episodes.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getNewestPodcasts","url":"https://opensubsonic.github.io/docs/endpoints/getnewestpodcasts/"}), 
    HttpApiEndpoint.get("getPodcastEpisode", "/rest/getPodcastEpisode", { query: GetPodcastEpisodeQuery, success: GetPodcastEpisode200, error: HttpApiSchema.Empty(404).annotate({ description: "Extension not supported." }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getPodcastEpisode")
      .annotate(OpenApi.Summary, "Returns details for a podcast episode.")
      .annotate(OpenApi.Description, "OpenSubsonic extension name getPodcastEpisode (As returned by `getOpenSubsonicExtensions`). Returns details for a podcast episode.")
      .annotate(OpenApi.ExternalDocs, {"description":"getPodcastEpisode","url":"https://opensubsonic.github.io/docs/endpoints/getpodcastepisode/"}), 
    HttpApiEndpoint.post("postGetPodcastEpisode", "/rest/getPodcastEpisode", { payload: PostGetPodcastEpisodeRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetPodcastEpisode200, error: [HttpApiSchema.Empty(404).annotate({ description: "Extension not supported." }), HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" })] })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetPodcastEpisode")
      .annotate(OpenApi.Summary, "Returns details for a podcast episode.")
      .annotate(OpenApi.Description, "OpenSubsonic extension name `getPodcastEpisode` (As returned by `getOpenSubsonicExtensions`). Returns details for a podcast episode.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getPodcastEpisode","url":"https://opensubsonic.github.io/docs/endpoints/getpodcastepisode/"}), 
    HttpApiEndpoint.get("getPodcasts", "/rest/getPodcasts", { query: GetPodcastsQuery, success: GetPodcasts200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getPodcasts")
      .annotate(OpenApi.Summary, "Returns all Podcast channels the server subscribes to, and (optionally) their episodes.")
      .annotate(OpenApi.Description, "Returns all Podcast channels the server subscribes to, and (optionally) their episodes. This method can also be used to return details for only one channel - refer to the id parameter. A typical use case for this method would be to first retrieve all channels without episodes, and then retrieve all episodes for the single channel the user selects.")
      .annotate(OpenApi.ExternalDocs, {"description":"getPodcasts","url":"https://opensubsonic.github.io/docs/endpoints/getpodcasts/"}), 
    HttpApiEndpoint.post("postGetPodcasts", "/rest/getPodcasts", { payload: [HttpApiSchema.NoContent, PostGetPodcastsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetPodcasts200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetPodcasts")
      .annotate(OpenApi.Summary, "Returns all Podcast channels the server subscribes to, and (optionally) their episodes.")
      .annotate(OpenApi.Description, "Returns all Podcast channels the server subscribes to, and (optionally) their episodes. This method can also be used to return details for only one channel - refer to the id parameter. A typical use case for this method would be to first retrieve all channels without episodes, and then retrieve all episodes for the single channel the user selects.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getPodcasts","url":"https://opensubsonic.github.io/docs/endpoints/getpodcasts/"}), 
    HttpApiEndpoint.get("refreshPodcasts", "/rest/refreshPodcasts", { success: RefreshPodcasts200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "refreshPodcasts")
      .annotate(OpenApi.Summary, "Requests the server to check for new Podcast episodes.")
      .annotate(OpenApi.Description, "Requests the server to check for new Podcast episodes. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).")
      .annotate(OpenApi.ExternalDocs, {"description":"refreshPodcasts","url":"https://opensubsonic.github.io/docs/endpoints/refreshpodcasts/"}), 
    HttpApiEndpoint.post("postRefreshPodcasts", "/rest/refreshPodcasts", { payload: [HttpApiSchema.NoContent, PostRefreshPodcastsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostRefreshPodcasts200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postRefreshPodcasts")
      .annotate(OpenApi.Summary, "Requests the server to check for new Podcast episodes.")
      .annotate(OpenApi.Description, "Requests the server to check for new Podcast episodes. Note: The user must be authorized for Podcast administration (see Settings > Users > User is allowed to administrate Podcasts).\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"refreshPodcasts","url":"https://opensubsonic.github.io/docs/endpoints/refreshpodcasts/"})) {}

class SharingGroup extends HttpApiGroup.make("Sharing")
  .add(HttpApiEndpoint.get("createShare", "/rest/createShare", { query: CreateShareQuery, success: CreateShare200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "createShare")
      .annotate(OpenApi.Summary, "Creates a public URL that can be used by anyone to stream music or video from the server.")
      .annotate(OpenApi.Description, "Creates a public URL that can be used by anyone to stream music or video from the server. The URL is short and suitable for posting on Facebook, Twitter etc. Note: The user must be authorized to share (see Settings > Users > User is allowed to share files with anyone). Since 1.6.0.")
      .annotate(OpenApi.ExternalDocs, {"description":"createShare","url":"https://opensubsonic.github.io/docs/endpoints/createshare/"}), 
    HttpApiEndpoint.post("postCreateShare", "/rest/createShare", { payload: PostCreateShareRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostCreateShare200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postCreateShare")
      .annotate(OpenApi.Summary, "Creates a public URL that can be used by anyone to stream music or video from the server.")
      .annotate(OpenApi.Description, "Creates a public URL that can be used by anyone to stream music or video from the server. The URL is short and suitable for posting on Facebook, Twitter etc. Note: The user must be authorized to share (see Settings > Users > User is allowed to share files with anyone). Since 1.6.0.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`).")
      .annotate(OpenApi.ExternalDocs, {"description":"createShare","url":"https://opensubsonic.github.io/docs/endpoints/createshare/"}), 
    HttpApiEndpoint.get("deleteShare", "/rest/deleteShare", { query: DeleteShareQuery, success: DeleteShare200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "deleteShare")
      .annotate(OpenApi.Summary, "Deletes an existing share.")
      .annotate(OpenApi.Description, "Deletes an existing share")
      .annotate(OpenApi.ExternalDocs, {"description":"deleteShare","url":"https://opensubsonic.github.io/docs/endpoints/deleteshare/"}), 
    HttpApiEndpoint.post("postDeleteShare", "/rest/deleteShare", { payload: PostDeleteShareRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostDeleteShare200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postDeleteShare")
      .annotate(OpenApi.Summary, "Deletes an existing share.")
      .annotate(OpenApi.Description, "Deletes an existing share.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"deleteShare","url":"https://opensubsonic.github.io/docs/endpoints/deleteshare/"}), 
    HttpApiEndpoint.get("getShares", "/rest/getShares", { success: GetShares200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getShares")
      .annotate(OpenApi.Summary, "Returns information about shared media this user is allowed to manage.")
      .annotate(OpenApi.Description, "Returns information about shared media this user is allowed to manage. Takes no extra parameters.")
      .annotate(OpenApi.ExternalDocs, {"description":"getShares","url":"https://opensubsonic.github.io/docs/endpoints/getshares/"}), 
    HttpApiEndpoint.post("postGetShares", "/rest/getShares", { payload: [HttpApiSchema.NoContent, PostGetSharesRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetShares200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetShares")
      .annotate(OpenApi.Summary, "Returns information about shared media this user is allowed to manage.")
      .annotate(OpenApi.Description, "Returns information about shared media this user is allowed to manage. Takes no extra parameters.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getShares","url":"https://opensubsonic.github.io/docs/endpoints/getshares/"}), 
    HttpApiEndpoint.get("updateShare", "/rest/updateShare", { query: UpdateShareQuery, success: UpdateShare200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "updateShare")
      .annotate(OpenApi.Summary, "Updates the description and/or expiration date for an existing share.")
      .annotate(OpenApi.Description, "Updates the description and/or expiration date for an existing share.")
      .annotate(OpenApi.ExternalDocs, {"description":"updateShare","url":"https://opensubsonic.github.io/docs/endpoints/updateshare/"}), 
    HttpApiEndpoint.post("postUpdateShare", "/rest/updateShare", { payload: PostUpdateShareRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostUpdateShare200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postUpdateShare")
      .annotate(OpenApi.Summary, "Updates the description and/or expiration date for an existing share.")
      .annotate(OpenApi.Description, "Updates the description and/or expiration date for an existing share.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"updateShare","url":"https://opensubsonic.github.io/docs/endpoints/updateshare/"})) {}

class MediaRetrievalGroup extends HttpApiGroup.make("Media Retrieval")
  .add(HttpApiEndpoint.get("download", "/rest/download", { query: DownloadQuery, success: Download200ApplicationBinary.pipe(HttpApiSchema.asUint8Array({ contentType: "application/binary" })) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "download")
      .annotate(OpenApi.Summary, "Downloads a given media file.")
      .annotate(OpenApi.Description, "Downloads a given media file. Similar to stream, but this method returns the original media data without transcoding or downsampling."), 
    HttpApiEndpoint.post("postDownload", "/rest/download", { payload: PostDownloadRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostDownload200ApplicationBinary.pipe(HttpApiSchema.asUint8Array({ contentType: "application/binary" })), error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postDownload")
      .annotate(OpenApi.Summary, "Downloads a given media file.")
      .annotate(OpenApi.Description, "Downloads a given media file. Similar to stream, but this method returns the original media data without transcoding or downsampling.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)"), 
    HttpApiEndpoint.get("getAvatar", "/rest/getAvatar", { query: GetAvatarQuery, success: GetAvatar200ApplicationBinary.pipe(HttpApiSchema.asUint8Array({ contentType: "application/binary" })) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getAvatar")
      .annotate(OpenApi.Summary, "Returns the avatar (personal image) for a user.")
      .annotate(OpenApi.Description, "Returns the avatar (personal image) for a user.")
      .annotate(OpenApi.ExternalDocs, {"description":"getAvatar","url":"https://opensubsonic.github.io/docs/endpoints/getavatar/"}), 
    HttpApiEndpoint.post("postGetAvatar", "/rest/getAvatar", { payload: PostGetAvatarRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetAvatar200ApplicationBinary.pipe(HttpApiSchema.asUint8Array({ contentType: "application/binary" })), error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetAvatar")
      .annotate(OpenApi.Summary, "Returns the avatar (personal image) for a user.")
      .annotate(OpenApi.Description, "Returns the avatar (personal image) for a user.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getAvatar","url":"https://opensubsonic.github.io/docs/endpoints/getavatar/"}), 
    HttpApiEndpoint.get("getCaptions", "/rest/getCaptions", { query: GetCaptionsQuery, success: [GetCaptions200ApplicationBinary.pipe(HttpApiSchema.asUint8Array({ contentType: "application/binary" })), GetCaptions200Text.pipe(HttpApiSchema.asText())] })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getCaptions")
      .annotate(OpenApi.Summary, "Returns captions (subtitles) for a video.")
      .annotate(OpenApi.Description, "Returns captions (subtitles) for a video. Use `getVideoInfo` to get a list of available captions.")
      .annotate(OpenApi.ExternalDocs, {"description":"getCaptions","url":"https://opensubsonic.github.io/docs/endpoints/getcaptions/"}), 
    HttpApiEndpoint.post("postGetCaptions", "/rest/getCaptions", { payload: PostGetCaptionsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: [PostGetCaptions200ApplicationBinary.pipe(HttpApiSchema.asUint8Array({ contentType: "application/binary" })), PostGetCaptions200Text.pipe(HttpApiSchema.asText())], error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetCaptions")
      .annotate(OpenApi.Summary, "Returns captions (subtitles) for a video.")
      .annotate(OpenApi.Description, "Returns captions (subtitles) for a video. Use `getVideoInfo` to get a list of available captions.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getCaptions","url":"https://opensubsonic.github.io/docs/endpoints/getcaptions/"}), 
    HttpApiEndpoint.get("getCoverArt", "/rest/getCoverArt", { query: GetCoverArtQuery, success: GetCoverArt200ApplicationBinary.pipe(HttpApiSchema.asUint8Array({ contentType: "application/binary" })) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getCoverArt")
      .annotate(OpenApi.Summary, "Returns a cover art image.")
      .annotate(OpenApi.Description, "Returns a cover art image.")
      .annotate(OpenApi.ExternalDocs, {"description":"getCoverArt","url":"https://opensubsonic.github.io/docs/endpoints/getcoverart/"}), 
    HttpApiEndpoint.post("postGetCoverArt", "/rest/getCoverArt", { payload: PostGetCoverArtRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetCoverArt200ApplicationBinary.pipe(HttpApiSchema.asUint8Array({ contentType: "application/binary" })), error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetCoverArt")
      .annotate(OpenApi.Summary, "Returns a cover art image.")
      .annotate(OpenApi.Description, "Returns a cover art image.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getCoverArt","url":"https://opensubsonic.github.io/docs/endpoints/getcoverart/"}), 
    HttpApiEndpoint.get("getLyrics", "/rest/getLyrics", { query: GetLyricsQuery, success: GetLyrics200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getLyrics")
      .annotate(OpenApi.Summary, "Searches for and returns lyrics for a given song.")
      .annotate(OpenApi.Description, "Searches for and returns lyrics for a given song.")
      .annotate(OpenApi.ExternalDocs, {"description":"getLyrics","url":"https://opensubsonic.github.io/docs/endpoints/getlyrics/"}), 
    HttpApiEndpoint.post("postGetLyrics", "/rest/getLyrics", { payload: [HttpApiSchema.NoContent, PostGetLyricsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetLyrics200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetLyrics")
      .annotate(OpenApi.Summary, "Searches for and returns lyrics for a given song.")
      .annotate(OpenApi.Description, "Searches for and returns lyrics for a given song.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)"), 
    HttpApiEndpoint.get("getLyricsBySongId", "/rest/getLyricsBySongId", { query: GetLyricsBySongIdQuery, success: GetLyricsBySongId200, error: HttpApiSchema.Empty(404).annotate({ description: "Extension not supported." }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getLyricsBySongId")
      .annotate(OpenApi.Summary, "Add support for synchronized lyrics, multiple languages, and retrieval by song ID.")
      .annotate(OpenApi.Description, "OpenSubsonic extension name `songLyrics` (As returned by `getOpenSubsonicExtensions`). Retrieves all structured lyrics from the server for a given song. The lyrics can come from embedded tags (SYLT/USLT), LRC file/text file, or any other external source.")
      .annotate(OpenApi.ExternalDocs, {"description":"getLyricsBySongId","url":"https://opensubsonic.github.io/docs/endpoints/getlyricsbysongid/"}), 
    HttpApiEndpoint.post("postGetLyricsBySongId", "/rest/getLyricsBySongId", { payload: PostGetLyricsBySongIdRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetLyricsBySongId200, error: [HttpApiSchema.Empty(404).annotate({ description: "Extension not supported." }), HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" })] })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetLyricsBySongId")
      .annotate(OpenApi.Summary, "Add support for synchronized lyrics, multiple languages, and retrieval by song ID.")
      .annotate(OpenApi.Description, "OpenSubsonic extension name `songLyrics` (As returned by `getOpenSubsonicExtensions`). Retrieves all structured lyrics from the server for a given song. The lyrics can come from embedded tags (SYLT/USLT), LRC file/text file, or any other external source.")
      .annotate(OpenApi.ExternalDocs, {"description":"getLyricsBySongId","url":"https://opensubsonic.github.io/docs/endpoints/getlyricsbysongid/"}), 
    HttpApiEndpoint.get("hlsM3U8", "/rest/hls.m3u8", { query: HlsM3U8Query })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "hls.m3u8")
      .annotate(OpenApi.Summary, "Downloads a given media file (HLS).")
      .annotate(OpenApi.Description, "Creates an HLS (HTTP Live Streaming) playlist used for streaming video or audio. HLS is a streaming protocol implemented by Apple and works by breaking the overall stream into a sequence of small HTTP-based file downloads. It’s supported by iOS and newer versions of Android. This method also supports adaptive bitrate streaming, see the bitRate parameter.")
      .annotate(OpenApi.ExternalDocs, {"description":"hls.m3u8","url":"https://opensubsonic.github.io/docs/endpoints/hls/"}), 
    HttpApiEndpoint.post("postHlsM3U8", "/rest/hls.m3u8", { payload: PostHlsM3U8RequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postHls.m3u8")
      .annotate(OpenApi.Summary, "Downloads a given media file (HLS).")
      .annotate(OpenApi.Description, "Creates an HLS (HTTP Live Streaming) playlist used for streaming video or audio. HLS is a streaming protocol implemented by Apple and works by breaking the overall stream into a sequence of small HTTP-based file downloads. It’s supported by iOS and newer versions of Android. This method also supports adaptive bitrate streaming, see the bitRate parameter.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"hls.m3u8","url":"https://opensubsonic.github.io/docs/endpoints/hls/"}), 
    HttpApiEndpoint.get("stream", "/rest/stream", { query: StreamQuery, success: Stream200ApplicationBinary.pipe(HttpApiSchema.asUint8Array({ contentType: "application/binary" })) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "stream")
      .annotate(OpenApi.Summary, "Streams a given media file.")
      .annotate(OpenApi.Description, "Streams a given media file.\n\nOpenSubsonic servers must not count access to this endpoint as a play and increase playcount. Clients can use the Scrobble endpoint to indicate that a media is played ensuring proper data in all cases.\n\nIf the server support the Transcode Offet extension, then it must accept the timeOffset parameter for music too.")
      .annotate(OpenApi.ExternalDocs, {"description":"stream","url":"https://opensubsonic.github.io/docs/endpoints/stream/"}), 
    HttpApiEndpoint.post("postStream", "/rest/stream", { payload: PostStreamRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostStream200ApplicationBinary.pipe(HttpApiSchema.asUint8Array({ contentType: "application/binary" })), error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postStream")
      .annotate(OpenApi.Summary, "Streams a given media file.")
      .annotate(OpenApi.Description, "Streams a given media file.\n\nOpenSubsonic servers must not count access to this endpoint as a play and increase playcount. Clients can use the Scrobble endpoint to indicate that a media is played ensuring proper data in all cases.\n\nIf the server supports the Transcode Offset extension, then it must accept the timeOffset parameter for music too.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")) {}

class BrowsingGroup extends HttpApiGroup.make("Browsing")
  .add(HttpApiEndpoint.get("findSonicPath", "/rest/findSonicPath", { query: FindSonicPathQuery, success: FindSonicPath200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "findSonicPath")
      .annotate(OpenApi.Summary, "Finds a sonic path between two songs based on audio similarity.")
      .annotate(OpenApi.Description, "Finds a path of songs connecting a start song to an end song, navigating through audio similarity space. Each song in the path includes its normalized similarity score from the start song.")
      .annotate(OpenApi.ExternalDocs, {"description":"findSonicPath","url":"https://opensubsonic.github.io/docs/endpoints/findsonicpath/"}), 
    HttpApiEndpoint.post("postFindSonicPath", "/rest/findSonicPath", { payload: PostFindSonicPathRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostFindSonicPath200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postFindSonicPath")
      .annotate(OpenApi.Summary, "Finds a sonic path between two songs based on audio similarity.")
      .annotate(OpenApi.Description, "Finds a path of songs connecting a start song to an end song, navigating through audio similarity space. Each song in the path includes its normalized similarity score from the start song.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"findSonicPath","url":"https://opensubsonic.github.io/docs/endpoints/findsonicpath/"}), 
    HttpApiEndpoint.get("getAlbum", "/rest/getAlbum", { query: GetAlbumQuery, success: GetAlbum200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getAlbum")
      .annotate(OpenApi.Summary, "Returns details for an album.")
      .annotate(OpenApi.Description, "Returns details for an album, including a list of songs. This method organizes music according to ID3 tags.")
      .annotate(OpenApi.ExternalDocs, {"description":"getAlbum","url":"https://opensubsonic.github.io/docs/endpoints/getalbum/"}), 
    HttpApiEndpoint.post("postGetAlbum", "/rest/getAlbum", { payload: PostGetAlbumRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetAlbum200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetAlbum")
      .annotate(OpenApi.Summary, "Returns details for an album.")
      .annotate(OpenApi.Description, "Returns details for an album, including a list of songs. This method organizes music according to ID3 tags.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getAlbum","url":"https://opensubsonic.github.io/docs/endpoints/getalbum/"}), 
    HttpApiEndpoint.get("getAlbumInfo", "/rest/getAlbumInfo", { query: GetAlbumInfoQuery, success: GetAlbumInfo200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getAlbumInfo")
      .annotate(OpenApi.Summary, "Returns album info.")
      .annotate(OpenApi.Description, "Returns album notes, image URLs etc, using data from last.fm.")
      .annotate(OpenApi.ExternalDocs, {"description":"getAlbumInfo","url":"https://opensubsonic.github.io/docs/endpoints/getalbuminfo/"}), 
    HttpApiEndpoint.post("postGetAlbumInfo", "/rest/getAlbumInfo", { payload: PostGetAlbumInfoRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetAlbumInfo200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetAlbumInfo")
      .annotate(OpenApi.Summary, "Returns album info.")
      .annotate(OpenApi.Description, "Returns album notes, image URLs etc, using data from last.fm.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getAlbumInfo","url":"https://opensubsonic.github.io/docs/endpoints/getalbuminfo/"}), 
    HttpApiEndpoint.get("getAlbumInfo2", "/rest/getAlbumInfo2", { query: GetAlbumInfo2Query, success: GetAlbumInfo2200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getAlbumInfo2")
      .annotate(OpenApi.Summary, "Returns album info (v2).")
      .annotate(OpenApi.Description, "Similar to getAlbumInfo, but organizes music according to ID3 tags.")
      .annotate(OpenApi.ExternalDocs, {"description":"getAlbumInfo2","url":"https://opensubsonic.github.io/docs/endpoints/getalbuminfo2/"}), 
    HttpApiEndpoint.post("postGetAlbumInfo2", "/rest/getAlbumInfo2", { payload: PostGetAlbumInfo2RequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetAlbumInfo2200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetAlbumInfo2")
      .annotate(OpenApi.Summary, "Returns album info (v2).")
      .annotate(OpenApi.Description, "Similar to getAlbumInfo, but organizes music according to ID3 tags.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getAlbumInfo2","url":"https://opensubsonic.github.io/docs/endpoints/getalbuminfo2/"}), 
    HttpApiEndpoint.get("getArtist", "/rest/getArtist", { query: GetArtistQuery, success: GetArtist200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getArtist")
      .annotate(OpenApi.Summary, "Returns details for an artist.")
      .annotate(OpenApi.Description, "Returns details for an artist, including a list of albums. This method organizes music according to ID3 tags.")
      .annotate(OpenApi.ExternalDocs, {"description":"getArtist","url":"https://opensubsonic.github.io/docs/endpoints/getartist/"}), 
    HttpApiEndpoint.post("postGetArtist", "/rest/getArtist", { payload: PostGetArtistRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetArtist200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetArtist")
      .annotate(OpenApi.Summary, "Returns details for an artist.")
      .annotate(OpenApi.Description, "Returns details for an artist, including a list of albums. This method organizes music according to ID3 tags.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getArtist","url":"https://opensubsonic.github.io/docs/endpoints/getartist/"}), 
    HttpApiEndpoint.get("getArtistInfo", "/rest/getArtistInfo", { query: GetArtistInfoQuery, success: GetArtistInfo200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getArtistInfo")
      .annotate(OpenApi.Summary, "Returns artist info.")
      .annotate(OpenApi.Description, "Returns artist info with biography, image URLs and similar artists, using data from last.fm.")
      .annotate(OpenApi.ExternalDocs, {"description":"getArtistInfo","url":"https://opensubsonic.github.io/docs/endpoints/getartistinfo/"}), 
    HttpApiEndpoint.post("postGetArtistInfo", "/rest/getArtistInfo", { payload: PostGetArtistInfoRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetArtistInfo200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetArtistInfo")
      .annotate(OpenApi.Summary, "Returns artist info.")
      .annotate(OpenApi.Description, "Returns artist info with biography, image URLs and similar artists, using data from last.fm.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getArtistInfo","url":"https://opensubsonic.github.io/docs/endpoints/getartistinfo/"}), 
    HttpApiEndpoint.get("getArtistInfo2", "/rest/getArtistInfo2", { query: GetArtistInfo2Query, success: GetArtistInfo2200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getArtistInfo2")
      .annotate(OpenApi.Summary, "Returns artist info (v2).")
      .annotate(OpenApi.Description, "Similar to `getArtistInfo`, but organizes music according to ID3 tags.")
      .annotate(OpenApi.ExternalDocs, {"description":"getArtistInfo2","url":"https://opensubsonic.github.io/docs/endpoints/getartistinfo2/"}), 
    HttpApiEndpoint.post("postGetArtistInfo2", "/rest/getArtistInfo2", { payload: PostGetArtistInfo2RequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetArtistInfo2200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetArtistInfo2")
      .annotate(OpenApi.Summary, "Returns artist info (v2).")
      .annotate(OpenApi.Description, "Similar to `getArtistInfo`, but organizes music according to ID3 tags.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getArtistInfo2","url":"https://opensubsonic.github.io/docs/endpoints/getartistinfo2/"}), 
    HttpApiEndpoint.get("getArtists", "/rest/getArtists", { query: GetArtistsQuery, success: GetArtists200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getArtists")
      .annotate(OpenApi.Summary, "Returns all artists.")
      .annotate(OpenApi.Description, "Similar to `getIndexes`, but organizes music according to ID3 tags.")
      .annotate(OpenApi.ExternalDocs, {"description":"getArtists","url":"https://opensubsonic.github.io/docs/endpoints/getartists/"}), 
    HttpApiEndpoint.post("postGetArtists", "/rest/getArtists", { payload: [HttpApiSchema.NoContent, PostGetArtistsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetArtists200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetArtists")
      .annotate(OpenApi.Summary, "Returns all artists.")
      .annotate(OpenApi.Description, "Similar to `getIndexes`, but organizes music according to ID3 tags.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getArtists","url":"https://opensubsonic.github.io/docs/endpoints/getartists/"}), 
    HttpApiEndpoint.get("getGenres", "/rest/getGenres", { success: GetGenres200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getGenres")
      .annotate(OpenApi.Summary, "Returns all genres.")
      .annotate(OpenApi.Description, "Returns all genres.")
      .annotate(OpenApi.ExternalDocs, {"description":"getGenres","url":"https://opensubsonic.github.io/docs/endpoints/getgenres/"}), 
    HttpApiEndpoint.post("postGetGenres", "/rest/getGenres", { payload: [HttpApiSchema.NoContent, PostGetGenresRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetGenres200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetGenres")
      .annotate(OpenApi.Summary, "Returns all genres.")
      .annotate(OpenApi.Description, "Returns all genres.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getGenres","url":"https://opensubsonic.github.io/docs/endpoints/getgenres/"}), 
    HttpApiEndpoint.get("getIndexes", "/rest/getIndexes", { query: GetIndexesQuery, success: GetIndexes200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getIndexes")
      .annotate(OpenApi.Summary, "Returns an indexed structure of all artists.")
      .annotate(OpenApi.Description, "Returns an indexed structure of all artists.")
      .annotate(OpenApi.ExternalDocs, {"description":"getIndexes","url":"https://opensubsonic.github.io/docs/endpoints/getindexes/"}), 
    HttpApiEndpoint.post("postGetIndexes", "/rest/getIndexes", { payload: [HttpApiSchema.NoContent, PostGetIndexesRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetIndexes200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetIndexes")
      .annotate(OpenApi.Summary, "Returns an indexed structure of all artists.")
      .annotate(OpenApi.Description, "Returns an indexed structure of all artists.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getIndexes","url":"https://opensubsonic.github.io/docs/endpoints/getindexes/"}), 
    HttpApiEndpoint.get("getMusicDirectory", "/rest/getMusicDirectory", { query: GetMusicDirectoryQuery, success: GetMusicDirectory200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getMusicDirectory")
      .annotate(OpenApi.Summary, "Returns a listing of all files in a music directory.")
      .annotate(OpenApi.Description, "Returns a listing of all files in a music directory. Typically used to get list of albums for an artist, or list of songs for an album.")
      .annotate(OpenApi.ExternalDocs, {"description":"getMusicDirectory","url":"https://opensubsonic.github.io/docs/endpoints/getmusicdirectory/"}), 
    HttpApiEndpoint.post("postGetMusicDirectory", "/rest/getMusicDirectory", { payload: PostGetMusicDirectoryRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetMusicDirectory200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetMusicDirectory")
      .annotate(OpenApi.Summary, "Returns a listing of all files in a music directory.")
      .annotate(OpenApi.Description, "Returns a listing of all files in a music directory. Typically used to get list of albums for an artist, or list of songs for an album.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getMusicDirectory","url":"https://opensubsonic.github.io/docs/endpoints/getmusicdirectory/"}), 
    HttpApiEndpoint.get("getMusicFolders", "/rest/getMusicFolders", { success: GetMusicFolders200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getMusicFolders")
      .annotate(OpenApi.Summary, "Returns all configured top-level music folders.")
      .annotate(OpenApi.Description, "Returns all configured top-level music folders. Takes no extra parameters.")
      .annotate(OpenApi.ExternalDocs, {"description":"getMusicFolders","url":"https://opensubsonic.github.io/docs/endpoints/getmusicfolders/"}), 
    HttpApiEndpoint.post("postGetMusicFolders", "/rest/getMusicFolders", { payload: [HttpApiSchema.NoContent, PostGetMusicFoldersRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetMusicFolders200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetMusicFolders")
      .annotate(OpenApi.Summary, "Returns all configured top-level music folders.")
      .annotate(OpenApi.Description, "Returns all configured top-level music folders. Takes no extra parameters.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getMusicFolders","url":"https://opensubsonic.github.io/docs/endpoints/getmusicfolders/"}), 
    HttpApiEndpoint.get("getSimilarSongs", "/rest/getSimilarSongs", { query: GetSimilarSongsQuery, success: GetSimilarSongs200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getSimilarSongs")
      .annotate(OpenApi.Summary, "Returns a random collection of songs from the given artist and similar artists.")
      .annotate(OpenApi.Description, "Returns a random collection of songs from the given artist and similar artists, using data from last.fm. Typically used for artist radio features.")
      .annotate(OpenApi.ExternalDocs, {"description":"getSimilarSongs","url":"https://opensubsonic.github.io/docs/endpoints/getsimilarsongs/"}), 
    HttpApiEndpoint.post("postGetSimilarSongs", "/rest/getSimilarSongs", { payload: PostGetSimilarSongsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetSimilarSongs200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetSimilarSongs")
      .annotate(OpenApi.Summary, "Returns a random collection of songs from the given artist and similar artists.")
      .annotate(OpenApi.Description, "Returns a random collection of songs from the given artist and similar artists, using data from last.fm. Typically used for artist radio features.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getSimilarSongs","url":"https://opensubsonic.github.io/docs/endpoints/getsimilarsongs/"}), 
    HttpApiEndpoint.get("getSimilarSongs2", "/rest/getSimilarSongs2", { query: GetSimilarSongs2Query, success: GetSimilarSongs2200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getSimilarSongs2")
      .annotate(OpenApi.Summary, "Returns a random collection of songs from the given artist and similar artists (v2).")
      .annotate(OpenApi.Description, "Similar to `getSimilarSongs`, but organizes music according to ID3 tags.")
      .annotate(OpenApi.ExternalDocs, {"description":"getSimilarSongs2","url":"https://opensubsonic.github.io/docs/endpoints/getsimilarsongs2/"}), 
    HttpApiEndpoint.post("postGetSimilarSongs2", "/rest/getSimilarSongs2", { payload: PostGetSimilarSongs2RequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetSimilarSongs2200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetSimilarSongs2")
      .annotate(OpenApi.Summary, "Returns a random collection of songs from the given artist and similar artists (v2).")
      .annotate(OpenApi.Description, "Similar to `getSimilarSongs`, but organizes music according to ID3 tags.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getSimilarSongs2","url":"https://opensubsonic.github.io/docs/endpoints/getsimilarsongs2/"}), 
    HttpApiEndpoint.get("getSonicSimilarTracks", "/rest/getSonicSimilarTracks", { query: GetSonicSimilarTracksQuery, success: GetSonicSimilarTracks200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getSonicSimilarTracks")
      .annotate(OpenApi.Summary, "Returns similar tracks based on sonic (audio) analysis.")
      .annotate(OpenApi.Description, "Returns tracks that are sonically similar to a given track, based on audio analysis. Each result includes its normalized similarity score from the query track.")
      .annotate(OpenApi.ExternalDocs, {"description":"getSonicSimilarTracks","url":"https://opensubsonic.github.io/docs/endpoints/getsonicsimilartracks/"}), 
    HttpApiEndpoint.post("postGetSonicSimilarTracks", "/rest/getSonicSimilarTracks", { payload: PostGetSonicSimilarTracksRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetSonicSimilarTracks200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetSonicSimilarTracks")
      .annotate(OpenApi.Summary, "Returns similar tracks based on sonic (audio) analysis.")
      .annotate(OpenApi.Description, "Returns tracks that are sonically similar to a given track, based on audio analysis. Each result includes its normalized similarity score from the query track.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getSonicSimilarTracks","url":"https://opensubsonic.github.io/docs/endpoints/getsonicsimilartracks/"}), 
    HttpApiEndpoint.get("getSong", "/rest/getSong", { query: GetSongQuery, success: GetSong200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getSong")
      .annotate(OpenApi.Summary, "Returns details for a song.")
      .annotate(OpenApi.Description, "Returns details for a song.")
      .annotate(OpenApi.ExternalDocs, {"description":"getSong","url":"https://opensubsonic.github.io/docs/endpoints/getsong/"}), 
    HttpApiEndpoint.post("postGetSong", "/rest/getSong", { payload: PostGetSongRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetSong200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetSong")
      .annotate(OpenApi.Summary, "Returns details for a song.")
      .annotate(OpenApi.Description, "Returns details for a song.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)"), 
    HttpApiEndpoint.get("getTopSongs", "/rest/getTopSongs", { query: GetTopSongsQuery, success: GetTopSongs200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getTopSongs")
      .annotate(OpenApi.Summary, "Returns top songs for the given artist.")
      .annotate(OpenApi.Description, "Returns top songs for the given artist, using data from last.fm.")
      .annotate(OpenApi.ExternalDocs, {"description":"getTopSongs","url":"https://opensubsonic.github.io/docs/endpoints/gettopsongs/"}), 
    HttpApiEndpoint.post("postGetTopSongs", "/rest/getTopSongs", { payload: PostGetTopSongsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetTopSongs200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetTopSongs")
      .annotate(OpenApi.Summary, "Returns top songs for the given artist.")
      .annotate(OpenApi.Description, "Returns top songs for the given artist, using data from last.fm.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getTopSongs","url":"https://opensubsonic.github.io/docs/endpoints/gettopsongs/"}), 
    HttpApiEndpoint.get("getVideoInfo", "/rest/getVideoInfo", { query: GetVideoInfoQuery, success: GetVideoInfo200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getVideoInfo")
      .annotate(OpenApi.Summary, "Returns details for a video.")
      .annotate(OpenApi.Description, "Returns details for a video, including information about available audio tracks, subtitles (captions) and conversions.")
      .annotate(OpenApi.ExternalDocs, {"description":"getVideoInfo","url":"https://opensubsonic.github.io/docs/endpoints/getvideoinfo/"}), 
    HttpApiEndpoint.post("postGetVideoInfo", "/rest/getVideoInfo", { payload: PostGetVideoInfoRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetVideoInfo200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetVideoInfo")
      .annotate(OpenApi.Summary, "Returns details for a video.")
      .annotate(OpenApi.Description, "Returns details for a video, including information about available audio tracks, subtitles (captions) and conversions.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getVideoInfo","url":"https://opensubsonic.github.io/docs/endpoints/getvideoinfo/"}), 
    HttpApiEndpoint.get("getVideos", "/rest/getVideos", { success: GetVideos200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getVideos")
      .annotate(OpenApi.Summary, "Returns all video files.")
      .annotate(OpenApi.Description, "Returns all video files.")
      .annotate(OpenApi.ExternalDocs, {"description":"getVideos","url":"https://opensubsonic.github.io/docs/endpoints/getvideos/"}), 
    HttpApiEndpoint.post("postGetVideos", "/rest/getVideos", { payload: [HttpApiSchema.NoContent, PostGetVideosRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetVideos200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetVideos")
      .annotate(OpenApi.Summary, "Returns all video files.")
      .annotate(OpenApi.Description, "Returns all video files.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getVideos","url":"https://opensubsonic.github.io/docs/endpoints/getvideos/"})) {}

class ListsGroup extends HttpApiGroup.make("Lists")
  .add(HttpApiEndpoint.get("getAlbumList", "/rest/getAlbumList", { query: GetAlbumListQuery, success: GetAlbumList200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getAlbumList")
      .annotate(OpenApi.Summary, "Returns a list of random, newest, highest rated etc. albums.")
      .annotate(OpenApi.Description, "Returns a list of random, newest, highest rated etc. albums. Similar to the album lists on the home page of the Subsonic web interface.")
      .annotate(OpenApi.ExternalDocs, {"description":"getAlbumList","url":"https://opensubsonic.github.io/docs/endpoints/getalbumlist/"}), 
    HttpApiEndpoint.post("postGetAlbumList", "/rest/getAlbumList", { payload: PostGetAlbumListRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetAlbumList200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetAlbumList")
      .annotate(OpenApi.Summary, "Returns a list of random, newest, highest rated etc. albums.")
      .annotate(OpenApi.Description, "Returns a list of random, newest, highest rated etc. albums. Similar to the album lists on the home page of the Subsonic web interface.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getAlbumList","url":"https://opensubsonic.github.io/docs/endpoints/getalbumlist/"}), 
    HttpApiEndpoint.get("getAlbumList2", "/rest/getAlbumList2", { query: GetAlbumList2Query, success: GetAlbumList2200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getAlbumList2")
      .annotate(OpenApi.Summary, "Returns a list of random, newest, highest rated etc. albums (v2).")
      .annotate(OpenApi.Description, "Similar to `getAlbumList`, but organizes music according to ID3 tags.")
      .annotate(OpenApi.ExternalDocs, {"description":"getAlbumList2","url":"https://opensubsonic.github.io/docs/endpoints/getalbumlist2/"}), 
    HttpApiEndpoint.post("postGetAlbumList2", "/rest/getAlbumList2", { payload: PostGetAlbumList2RequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetAlbumList2200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetAlbumList2")
      .annotate(OpenApi.Summary, "Returns a list of random, newest, highest rated etc. albums (v2).")
      .annotate(OpenApi.Description, "Similar to `getAlbumList`, but organizes music according to ID3 tags.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getAlbumList2","url":"https://opensubsonic.github.io/docs/endpoints/getalbumlist2/"}), 
    HttpApiEndpoint.get("getNowPlaying", "/rest/getNowPlaying", { success: GetNowPlaying200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getNowPlaying")
      .annotate(OpenApi.Summary, "Returns what is currently being played by all users.")
      .annotate(OpenApi.Description, "Returns what is currently being played by all users. Takes no extra parameters.")
      .annotate(OpenApi.ExternalDocs, {"description":"getNowPlaying","url":"https://opensubsonic.github.io/docs/endpoints/getnowplaying/"}), 
    HttpApiEndpoint.post("postGetNowPlaying", "/rest/getNowPlaying", { payload: [HttpApiSchema.NoContent, PostGetNowPlayingRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetNowPlaying200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetNowPlaying")
      .annotate(OpenApi.Summary, "Returns what is currently being played by all users.")
      .annotate(OpenApi.Description, "Returns what is currently being played by all users. Takes no extra parameters.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)"), 
    HttpApiEndpoint.get("getRandomSongs", "/rest/getRandomSongs", { query: GetRandomSongsQuery, success: GetRandomSongs200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getRandomSongs")
      .annotate(OpenApi.Summary, "Returns random songs matching the given criteria.")
      .annotate(OpenApi.Description, "Returns random songs matching the given criteria.")
      .annotate(OpenApi.ExternalDocs, {"description":"getRandomSongs","url":"https://opensubsonic.github.io/docs/endpoints/getrandomsongs/"}), 
    HttpApiEndpoint.post("postGetRandomSongs", "/rest/getRandomSongs", { payload: [HttpApiSchema.NoContent, PostGetRandomSongsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetRandomSongs200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetRandomSongs")
      .annotate(OpenApi.Summary, "Returns random songs matching the given criteria.")
      .annotate(OpenApi.Description, "Returns random songs matching the given criteria.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getRandomSongs","url":"https://opensubsonic.github.io/docs/endpoints/getrandomsongs/"}), 
    HttpApiEndpoint.get("getSongsByGenre", "/rest/getSongsByGenre", { query: GetSongsByGenreQuery, success: GetSongsByGenre200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getSongsByGenre")
      .annotate(OpenApi.Summary, "Returns songs in a given genre.")
      .annotate(OpenApi.Description, "Returns songs in a given genre.")
      .annotate(OpenApi.ExternalDocs, {"description":"getSongsByGenre","url":"https://opensubsonic.github.io/docs/endpoints/getsongsbygenre/"}), 
    HttpApiEndpoint.post("postGetSongsByGenre", "/rest/getSongsByGenre", { payload: PostGetSongsByGenreRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostGetSongsByGenre200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetSongsByGenre")
      .annotate(OpenApi.Summary, "Returns songs in a given genre.")
      .annotate(OpenApi.Description, "Returns songs in a given genre.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getSongsByGenre","url":"https://opensubsonic.github.io/docs/endpoints/getsongsbygenre/"}), 
    HttpApiEndpoint.get("getStarred", "/rest/getStarred", { query: GetStarredQuery, success: GetStarred200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getStarred")
      .annotate(OpenApi.Summary, "Returns starred songs, albums and artists.")
      .annotate(OpenApi.Description, "Returns starred songs, albums and artists.")
      .annotate(OpenApi.ExternalDocs, {"description":"getStarred","url":"https://opensubsonic.github.io/docs/endpoints/getstarred/"}), 
    HttpApiEndpoint.post("postGetStarred", "/rest/getStarred", { payload: [HttpApiSchema.NoContent, PostGetStarredRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetStarred200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetStarred")
      .annotate(OpenApi.Summary, "Returns starred songs, albums and artists.")
      .annotate(OpenApi.Description, "Returns starred songs, albums and artists.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getStarred","url":"https://opensubsonic.github.io/docs/endpoints/getstarred/"}), 
    HttpApiEndpoint.get("getStarred2", "/rest/getStarred2", { query: GetStarred2Query, success: GetStarred2200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getStarred2")
      .annotate(OpenApi.Summary, "Returns starred songs, albums and artists.")
      .annotate(OpenApi.Description, "Similar to `getStarred`, but organizes music according to ID3 tags.")
      .annotate(OpenApi.ExternalDocs, {"description":"getStarred2","url":"https://opensubsonic.github.io/docs/endpoints/getstarred2/"}), 
    HttpApiEndpoint.post("postGetStarred2", "/rest/getStarred2", { payload: [HttpApiSchema.NoContent, PostGetStarred2RequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetStarred2200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetStarred2")
      .annotate(OpenApi.Summary, "Returns starred songs, albums and artists.")
      .annotate(OpenApi.Description, "Similar to `getStarred`, but organizes music according to ID3 tags.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getStarred2","url":"https://opensubsonic.github.io/docs/endpoints/getstarred2/"})) {}

class SystemGroup extends HttpApiGroup.make("System")
  .add(HttpApiEndpoint.get("getLicense", "/rest/getLicense", { success: GetLicense200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getLicense")
      .annotate(OpenApi.Summary, "Get details about the software license.")
      .annotate(OpenApi.Description, "Get details about the software license.")
      .annotate(OpenApi.ExternalDocs, {"description":"getLicense","url":"https://opensubsonic.github.io/docs/endpoints/getlicense/"}), 
    HttpApiEndpoint.post("postGetLicense", "/rest/getLicense", { payload: [HttpApiSchema.NoContent, PostGetLicenseRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetLicense200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetLicense")
      .annotate(OpenApi.Summary, "Get details about the software license.")
      .annotate(OpenApi.Description, "Get details about the software license.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getLicense","url":"https://opensubsonic.github.io/docs/endpoints/getlicense/"}), 
    HttpApiEndpoint.get("getOpenSubsonicExtensions", "/rest/getOpenSubsonicExtensions", { success: GetOpenSubsonicExtensions200 })
      .annotate(OpenApi.Identifier, "getOpenSubsonicExtensions")
      .annotate(OpenApi.Summary, "List the OpenSubsonic extensions supported by this server.")
      .annotate(OpenApi.Description, "List the OpenSubsonic extensions supported by this server.")
      .annotate(OpenApi.ExternalDocs, {"description":"getOpenSubsonicExtensions","url":"https://opensubsonic.github.io/docs/endpoints/getopensubsonicextensions/"}), 
    HttpApiEndpoint.post("postGetOpenSubsonicExtensions", "/rest/getOpenSubsonicExtensions", { payload: [HttpApiSchema.NoContent, PostGetOpenSubsonicExtensionsRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetOpenSubsonicExtensions200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .annotate(OpenApi.Identifier, "postGetOpenSubsonicExtensions")
      .annotate(OpenApi.Summary, "List the OpenSubsonic extensions supported by this server.")
      .annotate(OpenApi.Description, "List the OpenSubsonic extensions supported by this server.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getOpenSubsonicExtensions","url":"https://opensubsonic.github.io/docs/endpoints/getopensubsonicextensions/"}), 
    HttpApiEndpoint.get("ping", "/rest/ping", { success: Ping200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "ping")
      .annotate(OpenApi.Summary, "Used to test connectivity with the server.")
      .annotate(OpenApi.Description, "Test connectivity with the server.")
      .annotate(OpenApi.ExternalDocs, {"description":"ping","url":"https://opensubsonic.github.io/docs/endpoints/ping/"}), 
    HttpApiEndpoint.post("postPing", "/rest/ping", { payload: [HttpApiSchema.NoContent, PostPingRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostPing200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postPing")
      .annotate(OpenApi.Summary, "Used to test connectivity with the server.")
      .annotate(OpenApi.Description, "Test connectivity with the server.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"ping","url":"https://opensubsonic.github.io/docs/endpoints/ping/"}), 
    HttpApiEndpoint.get("tokenInfo", "/rest/tokenInfo", { success: TokenInfo200, error: HttpApiSchema.Empty(404).annotate({ description: "Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "tokenInfo")
      .annotate(OpenApi.Summary, "Returns information about an API key")
      .annotate(OpenApi.Description, "OpenSubsonic extension name `apiKeyAuthentication` (As returned by `getOpenSubsonicExtensions`). Returns data about an API key.")
      .annotate(OpenApi.ExternalDocs, {"description":"tokenInfo","url":"https://opensubsonic.github.io/docs/endpoints/tokeninfo/"}), 
    HttpApiEndpoint.post("postTokenInfo", "/rest/tokenInfo", { payload: [HttpApiSchema.NoContent, PostTokenInfoRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostTokenInfo200, error: [HttpApiSchema.Empty(404).annotate({ description: "Extension not supported" }), HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" })] })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postTokenInfo")
      .annotate(OpenApi.Summary, "Returns information about an API key")
      .annotate(OpenApi.Description, "OpenSubsonic extension name `apiKeyAuthentication` (As returned by `getOpenSubsonicExtensions`). Returns data about an API key.")
      .annotate(OpenApi.ExternalDocs, {"description":"tokenInfo","url":"https://opensubsonic.github.io/docs/endpoints/tokeninfo/"})) {}

class TranscodingGroup extends HttpApiGroup.make("Transcoding")
  .add(HttpApiEndpoint.post("getTranscodeDecision", "/rest/getTranscodeDecision", { query: GetTranscodeDecisionQuery, payload: GetTranscodeDecisionRequestJson, success: GetTranscodeDecision200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getTranscodeDecision")
      .annotate(OpenApi.Summary, "Get Transcode Decision")
      .annotate(OpenApi.Description, "Returns a transcode decision for a given media file."), 
    HttpApiEndpoint.get("getTranscodeStream", "/rest/getTranscodeStream", { query: GetTranscodeStreamQuery, success: GetTranscodeStream200Binary.pipe(HttpApiSchema.asUint8Array()), error: [HttpApiSchema.Empty(400).annotate({ description: "Bad Request - The request was malformed or invalid." }), HttpApiSchema.Empty(401).annotate({ description: "Unauthorized - Authentication failed." }), HttpApiSchema.Empty(404).annotate({ description: "Not Found - The requested track does not exist." }), HttpApiSchema.Empty(500).annotate({ description: "Internal Server Error - The server encountered an error during transcoding." })] })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getTranscodeStream")
      .annotate(OpenApi.Summary, "Get Transcoded Stream")
      .annotate(OpenApi.Description, "Returns a transcoded media stream. Clients should not try to reconstruct the `transcodeParams`. Instead, they must use the `transcodeParams` provided in the response of the `getTranscodeDecision` endpoint.")) {}

class MediaLibraryScanningGroup extends HttpApiGroup.make("Media Library Scanning")
  .add(HttpApiEndpoint.get("getScanStatus", "/rest/getScanStatus", { success: GetScanStatus200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "getScanStatus")
      .annotate(OpenApi.Summary, "Returns the current status for media library scanning.")
      .annotate(OpenApi.Description, "Returns the current status for media library scanning. Takes no extra parameters.")
      .annotate(OpenApi.ExternalDocs, {"description":"getScanStatus","url":"https://opensubsonic.github.io/docs/endpoints/getscanstatus/"}), 
    HttpApiEndpoint.post("postGetScanStatus", "/rest/getScanStatus", { payload: [HttpApiSchema.NoContent, PostGetScanStatusRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostGetScanStatus200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postGetScanStatus")
      .annotate(OpenApi.Summary, "Returns the current status for media library scanning.")
      .annotate(OpenApi.Description, "Returns the current status for media library scanning. Takes no extra parameters.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"getScanStatus","url":"https://opensubsonic.github.io/docs/endpoints/getscanstatus/"}), 
    HttpApiEndpoint.get("startScan", "/rest/startScan", { success: StartScan200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "startScan")
      .annotate(OpenApi.Summary, "Initiates a rescan of the media libraries.")
      .annotate(OpenApi.Description, "Initiates a rescan of the media libraries. Takes no extra parameters.")
      .annotate(OpenApi.ExternalDocs, {"description":"startScan","url":"https://opensubsonic.github.io/docs/endpoints/startscan/"}), 
    HttpApiEndpoint.post("postStartScan", "/rest/startScan", { payload: [HttpApiSchema.NoContent, PostStartScanRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded())], success: PostStartScan200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postStartScan")
      .annotate(OpenApi.Summary, "Initiates a rescan of the media libraries.")
      .annotate(OpenApi.Description, "Initiates a rescan of the media libraries. Takes no extra parameters.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"startScan","url":"https://opensubsonic.github.io/docs/endpoints/startscan/"})) {}

class JukeboxGroup extends HttpApiGroup.make("Jukebox")
  .add(HttpApiEndpoint.get("jukeboxControl", "/rest/jukeboxControl", { query: JukeboxControlQuery, success: JukeboxControl200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "jukeboxControl")
      .annotate(OpenApi.Summary, "Controls the jukebox, i.e., playback directly on the server’s audio hardware.")
      .annotate(OpenApi.Description, "Controls the jukebox, i.e., playback directly on the server’s audio hardware. Note: The user must be authorized to control the jukebox (see Settings > Users > User is allowed to play files in jukebox mode).")
      .annotate(OpenApi.ExternalDocs, {"description":"jukeboxControl","url":"https://opensubsonic.github.io/docs/endpoints/jukeboxcontrol/"}), 
    HttpApiEndpoint.post("postJukeboxControl", "/rest/jukeboxControl", { payload: PostJukeboxControlRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostJukeboxControl200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postJukeboxControl")
      .annotate(OpenApi.Summary, "Controls the jukebox, i.e., playback directly on the server’s audio hardware.")
      .annotate(OpenApi.Description, "Controls the jukebox, i.e., playback directly on the server’s audio hardware. Note: The user must be authorized to control the jukebox (see Settings > Users > User is allowed to play files in jukebox mode).\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"jukeboxControl","url":"https://opensubsonic.github.io/docs/endpoints/jukeboxcontrol/"})) {}

class MediaAnnotationGroup extends HttpApiGroup.make("Media Annotation")
  .add(HttpApiEndpoint.get("reportPlayback", "/rest/reportPlayback", { query: ReportPlaybackQuery, success: ReportPlayback200, error: HttpApiSchema.Empty(404).annotate({ description: "Extension not supported." }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "reportPlayback")
      .annotate(OpenApi.Summary, "Reports playback timeline state for a song.")
      .annotate(OpenApi.Description, "OpenSubsonic extension name `playbackReport` (As returned by `getOpenSubsonicExtensions`). Reports playback timeline state for a song.")
      .annotate(OpenApi.ExternalDocs, {"description":"reportPlayback","url":"https://opensubsonic.github.io/docs/endpoints/reportplayback/"}), 
    HttpApiEndpoint.post("postReportPlayback", "/rest/reportPlayback", { payload: PostReportPlaybackRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostReportPlayback200, error: [HttpApiSchema.Empty(404).annotate({ description: "Extension not supported." }), HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" })] })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postReportPlayback")
      .annotate(OpenApi.Summary, "Reports playback timeline state for a song.")
      .annotate(OpenApi.Description, "OpenSubsonic extension name `playbackReport` (As returned by `getOpenSubsonicExtensions`). Reports playback timeline state for a song.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"reportPlayback","url":"https://opensubsonic.github.io/docs/endpoints/reportplayback/"}), 
    HttpApiEndpoint.get("scrobble", "/rest/scrobble", { query: ScrobbleQuery, success: Scrobble200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "scrobble")
      .annotate(OpenApi.Summary, "Registers the local playback of one or more media files.")
      .annotate(OpenApi.Description, "Registers the local playback of one or more media files. Typically used when playing media that is cached on the client. This operation includes the following:\n\n* “Scrobbles” the media files on last.fm if the user has configured his/her last.fm credentials on the server.\n* Updates the play count and last played timestamp for the media files. (Since 1.11.0)\n* Makes the media files appear in the “Now playing” page in the web app, and appear in the list of songs returned by getNowPlaying (Since 1.11.0)\n\nSince 1.8.0 you may specify multiple id (and optionally time) parameters to scrobble multiple files.")
      .annotate(OpenApi.ExternalDocs, {"description":"scrobble","url":"https://opensubsonic.github.io/docs/endpoints/scrobble/"}), 
    HttpApiEndpoint.post("postScrobble", "/rest/scrobble", { payload: PostScrobbleRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostScrobble200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postScrobble")
      .annotate(OpenApi.Summary, "Registers the local playback of one or more media files.")
      .annotate(OpenApi.Description, "Registers the local playback of one or more media files. Typically used when playing media that is cached on the client. This operation includes the following:\n\n* “Scrobbles” the media files on last.fm if the user has configured his/her last.fm credentials on the server.\n* Updates the play count and last played timestamp for the media files. (Since 1.11.0)\n* Makes the media files appear in the “Now playing” page in the web app, and appear in the list of songs returned by getNowPlaying (Since 1.11.0)\n\nSince 1.8.0 you may specify multiple id (and optionally time) parameters to scrobble multiple files.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"scrobble","url":"https://opensubsonic.github.io/docs/endpoints/scrobble/"}), 
    HttpApiEndpoint.get("setRating", "/rest/setRating", { query: SetRatingQuery, success: SetRating200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "setRating")
      .annotate(OpenApi.Summary, "Sets the rating for a music file.")
      .annotate(OpenApi.Description, "Sets the rating for a music file.")
      .annotate(OpenApi.ExternalDocs, {"description":"setRating","url":"https://opensubsonic.github.io/docs/endpoints/setrating/"}), 
    HttpApiEndpoint.post("postSetRating", "/rest/setRating", { payload: PostSetRatingRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostSetRating200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postSetRating")
      .annotate(OpenApi.Summary, "Sets the rating for a music file.")
      .annotate(OpenApi.Description, "Sets the rating for a music file.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)"), 
    HttpApiEndpoint.get("star", "/rest/star", { query: StarQuery, success: Star200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "star")
      .annotate(OpenApi.Summary, "Attaches a star to a song, album or artist.")
      .annotate(OpenApi.Description, "Attaches a star to a song, album or artist.")
      .annotate(OpenApi.ExternalDocs, {"description":"star","url":"https://opensubsonic.github.io/docs/endpoints/star/"}), 
    HttpApiEndpoint.post("postStar", "/rest/star", { payload: PostStarRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostStar200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postStar")
      .annotate(OpenApi.Summary, "Attaches a star to a song, album or artist.")
      .annotate(OpenApi.Description, "Attaches a star to a song, album or artist.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"star","url":"https://opensubsonic.github.io/docs/endpoints/star/"}), 
    HttpApiEndpoint.get("unstar", "/rest/unstar", { query: UnstarQuery, success: Unstar200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "unstar")
      .annotate(OpenApi.Summary, "Removes a star to a song, album or artist.")
      .annotate(OpenApi.Description, "Removes a star to a song, album or artist.")
      .annotate(OpenApi.ExternalDocs, {"description":"unstar","url":"https://opensubsonic.github.io/docs/endpoints/unstar/"}), 
    HttpApiEndpoint.post("postUnstar", "/rest/unstar", { payload: PostUnstarRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostUnstar200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postUnstar")
      .annotate(OpenApi.Summary, "Removes a star to a song, album or artist.")
      .annotate(OpenApi.Description, "Removes a star to a song, album or artist.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"unstar","url":"https://opensubsonic.github.io/docs/endpoints/unstar/"})) {}

class SearchingGroup extends HttpApiGroup.make("Searching")
  .add(HttpApiEndpoint.get("search", "/rest/search", { query: SearchQuery, success: Search200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "search")
      .annotate(OpenApi.Summary, "Returns a listing of files matching the given search criteria. Supports paging through the result.")
      .annotate(OpenApi.Description, "Deprecated since 1.4.0, use search2 instead.\n\nReturns a listing of files matching the given search criteria. Supports paging through the result.")
      .annotate(OpenApi.Deprecated, true)
      .annotate(OpenApi.ExternalDocs, {"description":"search","url":"https://opensubsonic.github.io/docs/endpoints/search/"}), 
    HttpApiEndpoint.post("postSearch", "/rest/search", { payload: PostSearchRequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostSearch200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postSearch")
      .annotate(OpenApi.Summary, "Returns a listing of files matching the given search criteria. Supports paging through the result.")
      .annotate(OpenApi.Description, "Deprecated since 1.4.0, use search2 instead.\n\nReturns a listing of files matching the given search criteria. Supports paging through the result.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.Deprecated, true)
      .annotate(OpenApi.ExternalDocs, {"description":"search","url":"https://opensubsonic.github.io/docs/endpoints/search/"}), 
    HttpApiEndpoint.get("search2", "/rest/search2", { query: Search2Query, success: Search2200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "search2")
      .annotate(OpenApi.Summary, "Returns a listing of files matching the given search criteria. Supports paging through the result. (v2)")
      .annotate(OpenApi.Description, "Returns albums, artists and songs matching the given search criteria. Supports paging through the result.")
      .annotate(OpenApi.ExternalDocs, {"description":"search2","url":"https://opensubsonic.github.io/docs/endpoints/search2/"}), 
    HttpApiEndpoint.post("postSearch2", "/rest/search2", { payload: PostSearch2RequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostSearch2200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postSearch2")
      .annotate(OpenApi.Summary, "Returns a listing of files matching the given search criteria. Supports paging through the result. (v2)")
      .annotate(OpenApi.Description, "Returns albums, artists and songs matching the given search criteria. Supports paging through the result.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"search2","url":"https://opensubsonic.github.io/docs/endpoints/search2/"}), 
    HttpApiEndpoint.get("search3", "/rest/search3", { query: Search3Query, success: Search3200 })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "search3")
      .annotate(OpenApi.Summary, "Returns albums, artists and songs matching the given search criteria. Supports paging through the result. (v3)")
      .annotate(OpenApi.Description, "Returns albums, artists and songs matching the given search criteria. Supports paging through the result.\n\nMusic is organized according to ID3 tags.")
      .annotate(OpenApi.ExternalDocs, {"description":"search3","url":"https://opensubsonic.github.io/docs/endpoints/search3/"}), 
    HttpApiEndpoint.post("postSearch3", "/rest/search3", { payload: PostSearch3RequestFormUrlEncoded.pipe(HttpApiSchema.asFormUrlEncoded()), success: PostSearch3200, error: HttpApiSchema.Empty(405).annotate({ description: "HTTP form POST (`formPost`) Extension not supported" }) })
      .middleware(ApiKeyAuthAndClientNameAndFormatAndProtocolVersionSecurityMiddleware)
      .middleware(ClientNameAndFormatAndLegacyPasswordAndProtocolVersionAndUsernameSecurityMiddleware)
      .middleware(ClientNameAndFormatAndProtocolVersionAndSaltAndTokenAndUsernameSecurityMiddleware)
      .annotate(OpenApi.Identifier, "postSearch3")
      .annotate(OpenApi.Summary, "Returns albums, artists and songs matching the given search criteria. Supports paging through the result. (v3)")
      .annotate(OpenApi.Description, "Returns albums, artists and songs matching the given search criteria. Supports paging through the result.\n\nMusic is organized according to ID3 tags.\n\nRequires OpenSubsonic extension name `formPost` (As returned by `getOpenSubsonicExtensions`)")
      .annotate(OpenApi.ExternalDocs, {"description":"search3","url":"https://opensubsonic.github.io/docs/endpoints/search3/"})) {}

export class OpenSubsonic extends HttpApi.make("OpenSubsonic")
  .annotate(OpenApi.Title, "OpenSubsonic API")
  .annotate(OpenApi.Version, "1.16.1")
  .annotate(OpenApi.Description, "OpenSubsonic API documentation.")
  .annotate(OpenApi.Servers, [{"url":"{url}","variables":{"url":{"default":"https://example-opensubsonic-compatible-server.com","description":"The URL of the OpenSubsonic server."}}}])
  .add(ChatGroup, UserManagementGroup, BookmarksGroup, InternetRadioGroup, PlaylistsGroup, PodcastGroup, SharingGroup, MediaRetrievalGroup, BrowsingGroup, ListsGroup, SystemGroup, TranscodingGroup, MediaLibraryScanningGroup, JukeboxGroup, MediaAnnotationGroup, SearchingGroup) {}

