import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { StoryRecapModule } from '../story-recap/story-recap.module';
import { TtsModule } from '../tts/tts.module';
import { RecapAudioController, RecapVoiceController } from './recap-audio.controller';
import { RecapAudioService } from './recap-audio.service';
import { RecapVoiceRepository } from './recap-voice.repository';

/** Fork. Series recaps read aloud by the server's text-to-speech voice. */
@Module({
  imports: [AiModule, StoryRecapModule, TtsModule],
  controllers: [RecapAudioController, RecapVoiceController],
  providers: [RecapAudioService, RecapVoiceRepository],
})
export class RecapAudioModule {}
