// @vitest-environment node

import { TECHS } from '../../catalog';
import { displacedContract } from '../displacedContract';

displacedContract(TECHS.filter((lesson) => lesson.id === 'olm-melee-4-1-setup-auto-special'));
