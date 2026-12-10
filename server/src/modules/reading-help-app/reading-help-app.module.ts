import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { ReadingHelpModule } from '../reading-help/reading-help.module';
import { ReadingHelpAppController } from './reading-help-app.controller';

/** Fork. Reading help for the fork's own app, without App Attest. */
@Module({
  imports: [AiModule, ReadingHelpModule],
  controllers: [ReadingHelpAppController],
})
export class ReadingHelpAppModule {}
