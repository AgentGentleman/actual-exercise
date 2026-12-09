import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { InitialFocus } from '@actual-app/components/initial-focus';
import { View } from '@actual-app/components/view';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';

export function WelcomeBackModal() {
  return (
    <Modal
      name="welcome-back"
      ariaLabelledBy="welcome-back-modal-title"
      containerProps={{ style: { width: 400 } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={
              <span id="welcome-back-modal-title">
                <Trans>Welcome back</Trans>
              </span>
            }
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <InitialFocus>
              <Button variant="primary" onPress={() => state.close()}>
                <Trans>Dismiss</Trans>
              </Button>
            </InitialFocus>
          </View>
        </>
      )}
    </Modal>
  );
}
