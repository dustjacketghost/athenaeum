import { Module } from '@nestjs/common';

import { StoryRecapModule } from '../story-recap/story-recap.module';
import { TtsModule } from '../tts/tts.module';
import { RecapAudioController } from './recap-audio.controller';
import { RecapAudioService } from './recap-audio.service';

/** Fork. Series recaps read aloud by the server's text-to-speech voice. */
@Module({
  imports: [StoryRecapModule, TtsModule],
  controllers: [RecapAudioController],
  providers: [RecapAudioService],
})
export class RecapAudioModule {}
